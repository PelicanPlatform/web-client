import { act, render, screen } from "@testing-library/react";
import type { ObjectListing } from "@pelicanplatform/web-client";
import { VirtuosoMockContext } from "react-virtuoso";

import AuthenticatedClient from "../src/AuthenticatedClient";

const mockClient = jest.fn();
jest.mock("@pelicanplatform/hooks", () => ({
  ...jest.requireActual("@pelicanplatform/hooks"),
  usePelicanClient: () => mockClient(),
}));

const holding = (name: string): ObjectListing => ({
  status: "ok",
  objects: [{ href: `/ns/${name}`, getcontentlength: 5, getlastmodified: "Mon, 28 Dec 2026 20:13:07 GMT", iscollection: false }] as ObjectListing["objects"],
});

test("renewing the token keeps the listing on screen while it reloads", async () => {
  (window as unknown as { Notification: unknown }).Notification = { permission: "denied" };
  const getObjectListing = jest.fn();
  const collections: never[] = [];
  const setObjectUrl = jest.fn();
  /** The page with a token that expires at `exp`. */
  const page = (exp: number) => {
    const token = { value: "jwt", iss: "", sub: "alice", aud: "any", iat: 0, exp, scope: "storage.read:/" };
    mockClient.mockReturnValue({
      enableAuth: true,
      authorized: true,
      error: null,
      objectUrl: "pelican://host/ns",
      setObjectUrl,
      collections,
      federation: { hostname: "host" },
      namespace: { prefix: "/ns", requireToken: true, token },
      getObjectListing,
      downloadsInProgress: {},
    });
    return (
      <VirtuosoMockContext.Provider value={{ viewportHeight: 2000, itemHeight: 36 }}>
        <AuthenticatedClient key="client" />
      </VirtuosoMockContext.Provider>
    );
  };

  const now = Math.floor(Date.now() / 1000);
  getObjectListing.mockResolvedValueOnce(holding("data.csv"));
  const { rerender } = render(page(now + 600));
  await screen.findByText("/data.csv");

  let finish: (listing: ObjectListing) => void = () => {};
  getObjectListing.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  rerender(page(now + 1200));
  expect(getObjectListing).toHaveBeenCalledTimes(2);
  expect(screen.getByText("/data.csv")).toBeTruthy();

  await act(async () => finish(holding("newer.csv")));
  expect(await screen.findByText("/newer.csv")).toBeTruthy();
});
