import { act, fireEvent, screen } from "@testing-library/react";
import type { ObjectList } from "@pelicanplatform/web-client";
import ObjectPicker from "../src/ObjectPicker";
import { collection, file, renderWithViewport } from "./helpers";

/** A listing keyed by path, shaped like PROPFIND Depth: 1 output (self entry first). */
const TREE: Record<string, ObjectList[]> = {
  "/ns/data": [
    collection("/ns/data/"),
    file("/ns/data/a.txt"),
    file("/ns/data/b.txt"),
    collection("/ns/data/sub"),
    file("/ns/elsewhere.txt"),
  ],
  "/ns/data/sub": [collection("/ns/data/sub/"), file("/ns/data/sub/c.txt")],
};

function lister(tree = TREE) {
  return jest.fn(async (path: string) => {
    const entries = tree[path];
    if (!entries) throw new Error(`no listing for ${path}`);
    return entries;
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

const checkboxes = () => screen.queryAllByRole("checkbox");

describe("ObjectPicker", () => {
  test("lists the initial collection without its own entry, outsiders, or a parent at the root", async () => {
    const listObjects = lister();
    renderWithViewport(<ObjectPicker listObjects={listObjects} initialPath="/ns/data/" onPicked={jest.fn()} />);

    expect(await screen.findByText("/a.txt")).toBeTruthy();
    expect(listObjects).toHaveBeenCalledWith("/ns/data");
    expect(screen.getByText("/b.txt")).toBeTruthy();
    expect(screen.getByText("/sub")).toBeTruthy();
    expect(screen.queryByText("..")).toBeNull();
    expect(screen.queryByText(/elsewhere/)).toBeNull();
    expect(checkboxes().map((c) => c.getAttribute("aria-label"))).toEqual(["Select /ns/data/a.txt", "Select /ns/data/b.txt"]);
    expect(screen.getAllByRole("button", { name: /^Explore / }).map((b) => b.getAttribute("aria-label"))).toEqual([
      "Explore /ns/data/sub",
    ]);
  });

  test("navigates into a collection and back by '..' and by breadcrumb", async () => {
    const listObjects = lister();
    renderWithViewport(<ObjectPicker listObjects={listObjects} initialPath="/ns/data" onPicked={jest.fn()} />);

    fireEvent.click(await screen.findByText("/sub"));
    expect(await screen.findByText("/c.txt")).toBeTruthy();
    expect(listObjects).toHaveBeenLastCalledWith("/ns/data/sub");
    expect(screen.getByText("sub")).toBeTruthy();

    fireEvent.click(screen.getByText(".."));
    expect(await screen.findByText("/a.txt")).toBeTruthy();
    expect(screen.queryByText("..")).toBeNull();

    fireEvent.click(screen.getByText("/sub"));
    await screen.findByText("/c.txt");
    fireEvent.click(screen.getByRole("button", { name: "/ns/data" }));
    expect(await screen.findByText("/a.txt")).toBeTruthy();
  });

  test("single mode keeps only the latest choice", async () => {
    const onPicked = jest.fn();
    renderWithViewport(<ObjectPicker listObjects={lister()} initialPath="/ns/data" onPicked={onPicked} />);

    fireEvent.click(await screen.findByText("/a.txt"));
    fireEvent.click(screen.getByText("/b.txt"));
    fireEvent.click(screen.getByRole("button", { name: "Select" }));

    expect(onPicked).toHaveBeenCalledWith(["/ns/data/b.txt"]);
  });

  test("multiple mode keeps choices across navigation, and a second click unpicks", async () => {
    const onPicked = jest.fn();
    renderWithViewport(<ObjectPicker listObjects={lister()} initialPath="/ns/data" multiple onPicked={onPicked} confirmLabel="Use" />);

    fireEvent.click(await screen.findByText("/a.txt"));
    fireEvent.click(screen.getByText("/b.txt"));
    fireEvent.click(screen.getByText("/b.txt"));
    fireEvent.click(screen.getByText("/sub"));
    fireEvent.click(await screen.findByText("/c.txt"));
    expect(screen.getByText("2 selected")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Use" }));

    expect(onPicked).toHaveBeenCalledWith(["/ns/data/a.txt", "/ns/data/sub/c.txt"]);
  });

  test("confirm is disabled until something is picked; Cancel only when the host handles it", async () => {
    const onCancel = jest.fn();
    const { rerender } = renderWithViewport(
      <ObjectPicker listObjects={lister()} initialPath="/ns/data" onPicked={jest.fn()} onCancel={onCancel} />,
    );
    await screen.findByText("/a.txt");
    expect((screen.getByRole("button", { name: "Select" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    rerender(<ObjectPicker listObjects={lister()} initialPath="/ns/data" onPicked={jest.fn()} />);
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
  });

  test("a failed listing shows its message and Retry lists again", async () => {
    const listObjects = jest
      .fn<Promise<ObjectList[]>, [string]>()
      .mockRejectedValueOnce(new Error("403 Forbidden"))
      .mockResolvedValueOnce(TREE["/ns/data"]);
    renderWithViewport(<ObjectPicker listObjects={listObjects} initialPath="/ns/data" onPicked={jest.fn()} />);

    expect(await screen.findByText("403 Forbidden")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("/a.txt")).toBeTruthy();
    expect(listObjects).toHaveBeenCalledTimes(2);
  });

  test("a listing that arrives after the user moved on is discarded", async () => {
    const slow = deferred<ObjectList[]>();
    const listObjects = jest.fn(async (path: string) => (path === "/ns/data/sub" ? slow.promise : TREE[path]));
    renderWithViewport(<ObjectPicker listObjects={listObjects} initialPath="/ns/data" onPicked={jest.fn()} />);

    fireEvent.click(await screen.findByText("/sub"));
    fireEvent.click(screen.getByRole("button", { name: "/ns/data" }));
    expect(await screen.findByText("/a.txt")).toBeTruthy();
    await act(async () => slow.resolve(TREE["/ns/data/sub"]));

    expect(screen.queryByText("/c.txt")).toBeNull();
    expect(screen.getByText("/a.txt")).toBeTruthy();
  });

  test("starts below rootPath with a way up, and clamps a start outside it", async () => {
    const listObjects = lister();
    const { unmount } = renderWithViewport(
      <ObjectPicker listObjects={listObjects} rootPath="/ns/data" initialPath="/ns/data/sub" onPicked={jest.fn()} />,
    );
    expect(await screen.findByText("/c.txt")).toBeTruthy();
    fireEvent.click(screen.getByText(".."));
    expect(await screen.findByText("/a.txt")).toBeTruthy();
    expect(screen.queryByText("..")).toBeNull();
    unmount();

    const clamped = lister();
    renderWithViewport(<ObjectPicker listObjects={clamped} rootPath="/ns/data" initialPath="/ns" onPicked={jest.fn()} />);
    expect(await screen.findByText("/a.txt")).toBeTruthy();
    expect(clamped.mock.calls).toEqual([["/ns/data"]]);
  });

  test("a host passing a new listObjects each render does not refetch", async () => {
    const first = lister();
    const { rerender } = renderWithViewport(<ObjectPicker listObjects={first} initialPath="/ns/data" onPicked={jest.fn()} />);
    await screen.findByText("/a.txt");

    const second = lister();
    rerender(<ObjectPicker listObjects={second} initialPath="/ns/data" onPicked={jest.fn()} />);
    fireEvent.click(screen.getByText("/sub"));
    await screen.findByText("/c.txt");

    expect(first.mock.calls).toEqual([["/ns/data"]]);
    expect(second.mock.calls).toEqual([["/ns/data/sub"]]);
  });
});
