import { describe, expect, test } from "@jest/globals";

import { namespaceForPath } from "../src/util";

describe("namespaceForPath", () => {
  const prefixes = ["/public", "/test", "/test/data"];

  test("a namespace root belongs to itself", () => {
    expect(namespaceForPath("/test", prefixes)).toBe("/test");
    expect(namespaceForPath("/public", prefixes)).toBe("/public");
  });

  test("a path below a namespace belongs to it", () => {
    expect(namespaceForPath("/public/docs/sample.csv", prefixes)).toBe("/public");
    expect(namespaceForPath("/test/other/cannon.lock", prefixes)).toBe("/test");
  });

  test("the longest matching prefix wins when namespaces nest", () => {
    expect(namespaceForPath("/test/data/cannon.lock", prefixes)).toBe("/test/data");
    expect(namespaceForPath("/test/data", prefixes)).toBe("/test/data");
  });

  test("a prefix only matches on a path boundary", () => {
    // /testing merely starts with the same letters as /test; it is not inside it.
    expect(namespaceForPath("/testing/file", prefixes)).toBeUndefined();
    expect(namespaceForPath("/publicity", prefixes)).toBeUndefined();
  });

  test("a path under no namespace has none", () => {
    expect(namespaceForPath("/elsewhere/file", prefixes)).toBeUndefined();
    expect(namespaceForPath("/test", [])).toBeUndefined();
  });

  test("a prefix written with a trailing slash still matches", () => {
    expect(namespaceForPath("/test/file", ["/test/"])).toBe("/test/");
    expect(namespaceForPath("/test", ["/test/"])).toBe("/test/");
  });

  test("the order prefixes are given in does not matter", () => {
    expect(namespaceForPath("/test/data/x", ["/test/data", "/test"])).toBe("/test/data");
    expect(namespaceForPath("/test/data/x", ["/test", "/test/data"])).toBe("/test/data");
  });
});
