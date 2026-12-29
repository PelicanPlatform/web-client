import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { usePelicanClient } from "@pelicanplatform/hooks";
import type { Token } from "@pelicanplatform/web-client";
import { VirtuosoMockContext } from "react-virtuoso";

import { OriginClientBody, OriginClientProvider } from "../src/OriginClient/OriginClient";

const mockSilentLogin = jest.fn();
const mockExchange = jest.fn();
const mockRedirectLogin = jest.fn();
jest.mock("@pelicanplatform/web-client", () => ({
  ...jest.requireActual("@pelicanplatform/web-client"),
  silentLogin: (...args: unknown[]) => mockSilentLogin(...args),
  exchangeCodeForToken: (...args: unknown[]) => mockExchange(...args),
  startAuthorizationCodeFlow: (...args: unknown[]) => mockRedirectLogin(...args),
}));

const ORIGIN = "https://origin.example.org";
const HOST = "origin.example.org";

/** A listing of `path` holding one file named `name`. */
const listingOf = (path: string, name?: string) => `<D:multistatus xmlns:D="DAV:">
<D:response><D:href>${path}/</D:href><D:propstat><D:prop><D:resourcetype><D:collection/></D:resourcetype><D:getlastmodified>Mon, 28 Dec 2026 20:13:07 GMT</D:getlastmodified></D:prop></D:propstat></D:response>
${name ? `<D:response><D:href>${path}/${name}</D:href><D:propstat><D:prop><D:resourcetype></D:resourcetype><D:getcontentlength>5</D:getcontentlength><D:getlastmodified>Mon, 28 Dec 2026 20:13:07 GMT</D:getlastmodified></D:prop></D:propstat></D:response>` : ""}
</D:multistatus>`;

const tokenWith = (scope: string): Token => {
  const now = Math.floor(Date.now() / 1000);
  return { value: "jwt", iss: ORIGIN, sub: "alice", aud: "any", iat: now, exp: now + 600, scope };
};

/** Responses to PROPFIND by path; anything else is a 404. */
let listings: Record<string, { status: number; body?: string }>;
const propfinds = () =>
  (global.fetch as jest.Mock).mock.calls.filter(([, init]) => init?.method === "PROPFIND").map(([url]) => new URL(String(url)).pathname);

/** Moves the browser from outside it, as a host page's own controls do. */
function GoTo({ path }: { path: string }) {
  const { setObjectUrl } = usePelicanClient();
  return <button onClick={() => setObjectUrl(`pelican://${HOST}${path}`)}>go to {path}</button>;
}

const open = (path: string, { autoLogin = true, namespaces = [{ prefix: "/priv", issuer: `${ORIGIN}/issuer`, requireToken: true }], goTo = "/priv/alice" } = {}) =>
  render(
    <VirtuosoMockContext.Provider value={{ viewportHeight: 2000, itemHeight: 36 }}>
      <OriginClientProvider originBaseUrl={ORIGIN} namespaces={namespaces} initialPath={path}>
        <OriginClientBody autoLogin={autoLogin} />
        <GoTo path={goTo} />
      </OriginClientProvider>
    </VirtuosoMockContext.Provider>
  );

beforeEach(() => {
  sessionStorage.clear();
  window.history.replaceState(null, "", "/view/origin/client/");
  (window as unknown as { Notification: unknown }).Notification = { permission: "denied" };
  jest.spyOn(console, "log").mockImplementation(() => {});
  jest.spyOn(console, "warn").mockImplementation(() => {});
  listings = {};
  mockRedirectLogin.mockReset().mockResolvedValue(undefined);
  mockSilentLogin.mockReset().mockResolvedValue({ code: "code" });
  mockExchange.mockReset().mockResolvedValue(tokenWith("storage.read:/alice"));
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname.includes(".well-known")) {
      const body = { issuer: ORIGIN, jwks_uri: "", authorization_endpoint: `${ORIGIN}/authorize`, token_endpoint: `${ORIGIN}/token` };
      return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body), headers: new Headers() };
    }
    const found = init?.method === "PROPFIND" ? listings[url.pathname] : undefined;
    return { ok: !!found && found.status < 300, status: found?.status ?? 404, statusText: "", text: async () => found?.body ?? "", headers: new Headers() };
  }) as unknown as typeof fetch;
});

afterEach(() => jest.restoreAllMocks());

test("a link into a private collection lists it once signed in", async () => {
  listings["/priv/alice"] = { status: 207, body: listingOf("/priv/alice", "data.csv") };
  open("/priv/alice");
  expect(await screen.findByText("/data.csv")).toBeTruthy();
  expect(screen.queryByText(/empty directory/)).toBeNull();
});

test("a path in none of the namespaces is not reported as an empty directory", async () => {
  open("/hidden/alice", { autoLogin: false });
  expect(await screen.findByText(/may need to sign in to view it/)).toBeTruthy();
  expect(screen.queryByText(/empty/)).toBeNull();
  expect(propfinds()).toEqual([]);
});

test("a path in none of the namespaces does not wait for a login", async () => {
  open("/hidden/alice", { autoLogin: true });
  expect(await screen.findByText(/may need to sign in to view it/)).toBeTruthy();
  expect(mockSilentLogin).not.toHaveBeenCalled();
});

test.each([1, 2])("the selector leads from outside every namespace into one of %d", async (count) => {
  const namespaces = ["/pub", "/more"].slice(0, count).map((prefix) => ({ prefix, issuer: `${ORIGIN}/issuer`, requireToken: false }));
  listings["/pub"] = { status: 207, body: listingOf("/pub", "data.csv") };
  open("/hidden/alice", { autoLogin: false, namespaces });
  await screen.findByText(/may need to sign in to view it/);

  const selector = screen.getByRole("combobox");
  expect(selector.textContent).not.toMatch(/pub|more/);
  fireEvent.mouseDown(selector);
  fireEvent.click(await screen.findByRole("option", { name: "/pub" }));
  expect(await screen.findByText("/data.csv")).toBeTruthy();
  // With one namespace there is nothing left to choose.
  expect(screen.queryAllByRole("combobox")).toHaveLength(count - 1);
});

test("a private path asks a visitor who is not signed in to authenticate", async () => {
  open("/priv/alice", { autoLogin: false });
  expect(await screen.findByText(/Authentication is required/)).toBeTruthy();
});

test("moving the browser from outside leaves the collections list", async () => {
  listings["/priv/alice"] = { status: 207, body: listingOf("/priv/alice", "data.csv") };
  open("/priv");
  expect(await screen.findByRole("columnheader", { name: "Collection" })).toBeTruthy();
  act(() => { fireEvent.click(screen.getByText("go to /priv/alice")); });
  expect(await screen.findByText("/data.csv")).toBeTruthy();
  expect(screen.queryByRole("columnheader", { name: "Collection" })).toBeNull();
});

test("a collection the token does not cover says so", async () => {
  open("/priv/bob");
  expect(await screen.findByText(/don't have permission to view \/bob/)).toBeTruthy();
  expect(screen.getByRole("columnheader", { name: "Collection" })).toBeTruthy();
  expect(propfinds()).toEqual([]);
});

test("a collection the token can only write to offers uploading", async () => {
  mockExchange.mockResolvedValue(tokenWith("storage.read:/alice storage.create:/drop"));
  open("/priv/drop");
  expect(await screen.findByText(/You can upload files here/)).toBeTruthy();
});

test("a missing directory the token can write to has no objects yet", async () => {
  mockExchange.mockResolvedValue(tokenWith("storage.read:/alice storage.create:/alice"));
  open("/priv/alice/new");
  expect(await screen.findByText("This path has no objects yet.")).toBeTruthy();
});

test("a missing directory is told apart from an empty one", async () => {
  open("/priv/alice/missing", { goTo: "/priv/alice/empty" });
  expect(await screen.findByText("This directory doesn't exist.")).toBeTruthy();

  listings["/priv/alice/empty"] = { status: 207, body: listingOf("/priv/alice/empty") };
  act(() => { fireEvent.click(screen.getByText("go to /priv/alice/empty")); });
  await waitFor(() => expect(screen.queryByText("This directory doesn't exist.")).toBeNull());
  // Only the way back up is listed.
  expect(await screen.findByText("..")).toBeTruthy();
});

test("a failed listing is not reported as an empty directory", async () => {
  listings["/priv/alice"] = { status: 500 };
  open("/priv/alice");
  expect(await screen.findByText("This directory could not be loaded.")).toBeTruthy();
});

test("a link below a namespace at the root signs in", async () => {
  mockExchange.mockResolvedValue(tokenWith("storage.read:/alice"));
  listings["/alice"] = { status: 207, body: listingOf("/alice", "data.csv") };
  open("/alice", { namespaces: [{ prefix: "/", issuer: `${ORIGIN}/issuer`, requireToken: true }] });
  expect(await screen.findByText("/data.csv")).toBeTruthy();
});

describe("when the token expires while the browser is open", () => {
  const openThenExpire = async () => {
    listings["/priv/alice"] = { status: 207, body: listingOf("/priv/alice", "data.csv") };
    listings["/priv/alice/sub"] = { status: 207, body: listingOf("/priv/alice/sub", "deep.csv") };
    open("/priv/alice", { goTo: "/priv/alice/sub" });
    await screen.findByText("/data.csv");
    const later = Date.now() + 3600 * 1000;
    jest.spyOn(Date, "now").mockImplementation(() => later);
  };

  test("moving on renews it", async () => {
    await openThenExpire();
    mockExchange.mockResolvedValue(tokenWith("storage.read:/alice"));
    act(() => { fireEvent.click(screen.getByText("go to /priv/alice/sub")); });
    expect(screen.queryByText(/don't have permission/)).toBeNull();
    expect(await screen.findByText("/deep.csv")).toBeTruthy();
    expect(mockSilentLogin).toHaveBeenCalledTimes(2);
  });

  test("moving on starts a login when the session has ended too", async () => {
    await openThenExpire();
    mockSilentLogin.mockRejectedValue(new Error("login_required"));
    act(() => { fireEvent.click(screen.getByText("go to /priv/alice/sub")); });
    await waitFor(() => expect(mockRedirectLogin).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/don't have permission/)).toBeNull();
  });
});

const PUBLIC = [{ prefix: "/priv", issuer: `${ORIGIN}/issuer`, requireToken: false }];
const location = () => screen.getByRole("navigation", { name: "Current path" });

test("at the namespace root the header shows just the namespace", async () => {
  listings["/priv"] = { status: 207, body: listingOf("/priv", "data.csv") };
  open("/priv", { namespaces: PUBLIC });
  await screen.findByText("/data.csv");
  expect(location().textContent).toBe("/priv");
});

test("a directory in the header opens it", async () => {
  listings["/priv/a/b"] = { status: 207, body: listingOf("/priv/a/b", "deep.csv") };
  listings["/priv/a"] = { status: 207, body: listingOf("/priv/a", "shallow.csv") };
  open("/priv/a/b", { namespaces: PUBLIC });
  await screen.findByText("/deep.csv");
  expect(location().textContent).toBe("/priv/a/b");

  fireEvent.click(screen.getByRole("button", { name: "a" }));
  expect(await screen.findByText("/shallow.csv")).toBeTruthy();
  expect(location().textContent).toBe("/priv/a");
});
