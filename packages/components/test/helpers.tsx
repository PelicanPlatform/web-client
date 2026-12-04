import { render } from "@testing-library/react";
import type { ObjectList } from "@pelicanplatform/web-client";
import type { ReactElement } from "react";
import { VirtuosoMockContext } from "react-virtuoso";

/** TableVirtuoso renders no rows in jsdom without a measured viewport. */
export function renderWithViewport(ui: ReactElement) {
  const wrap = (node: ReactElement) => (
    <VirtuosoMockContext.Provider value={{ viewportHeight: 2000, itemHeight: 36 }}>{node}</VirtuosoMockContext.Provider>
  );
  const result = render(wrap(ui));
  return { ...result, rerender: (next: ReactElement) => result.rerender(wrap(next)) };
}

export function file(href: string, size = 10): ObjectList {
  return {
    href,
    getcontentlength: size,
    getlastmodified: "Mon, 01 Dec 2026 00:00:00 GMT",
    resourcetype: "",
    iscollection: false,
    executable: "",
    status: "",
  };
}

export function collection(href: string): ObjectList {
  return { ...file(href, 0), resourcetype: "collection", iscollection: true };
}
