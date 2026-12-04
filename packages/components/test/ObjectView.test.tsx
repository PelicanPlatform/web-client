import { fireEvent, screen } from "@testing-library/react";
import ObjectView from "../src/ObjectView";
import { file, renderWithViewport } from "./helpers";

describe("ObjectView", () => {
  test("downloads on click when not selecting", () => {
    const onDownload = jest.fn();
    renderWithViewport(<ObjectView objectList={[file("/ns/a.txt")]} namespace="/ns" onExplore={jest.fn()} onDownload={onDownload} />);

    fireEvent.click(screen.getByText("/a.txt"));
    fireEvent.click(screen.getByRole("button", { name: "Download /ns/a.txt" }));

    expect(onDownload.mock.calls).toEqual([["/ns/a.txt"], ["/ns/a.txt"]]);
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  test("selects instead of downloading in selection mode", () => {
    const onDownload = jest.fn();
    const onSelect = jest.fn();
    renderWithViewport(
      <ObjectView
        objectList={[file("/ns/a.txt"), file("/ns/b.txt")]}
        namespace="/ns"
        onExplore={jest.fn()}
        onDownload={onDownload}
        onSelect={onSelect}
        selected={new Set(["/ns/b.txt"])}
      />,
    );

    fireEvent.click(screen.getByText("/a.txt"));
    fireEvent.click(screen.getByRole("checkbox", { name: "Select /ns/b.txt" }));

    expect(onSelect.mock.calls).toEqual([["/ns/a.txt"], ["/ns/b.txt"]]);
    expect(onDownload).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /^Download/ })).toBeNull();
    expect((screen.getByRole("checkbox", { name: "Select /ns/a.txt" }) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByRole("checkbox", { name: "Select /ns/b.txt" }) as HTMLInputElement).checked).toBe(true);
  });

  test("shows the host's empty message", () => {
    renderWithViewport(<ObjectView objectList={[]} onExplore={jest.fn()} emptyMessage="Nothing here." />);
    expect(screen.getByText("Nothing here.")).toBeTruthy();
    expect(screen.queryByText(/upload files here/)).toBeNull();
  });
});
