import { describe, expect, test } from "@jest/globals";

import { isWithin, normalizePath, parentOf } from "../src/util";

describe("normalizePath", () => {
  test("drops trailing slashes", () => {
    expect(normalizePath("/a/b/")).toBe("/a/b");
    expect(normalizePath("/a/b//")).toBe("/a/b");
    expect(normalizePath("/a/b")).toBe("/a/b");
  });

  test("keeps the root", () => {
    expect(normalizePath("/")).toBe("/");
    expect(normalizePath("//")).toBe("/");
    expect(normalizePath("")).toBe("/");
  });
});

describe("isWithin", () => {
  test("a path is within itself", () => {
    expect(isWithin("/test", "/test")).toBe(true);
  });

  test("a path below the parent is within it", () => {
    expect(isWithin("/test", "/test/a")).toBe(true);
    expect(isWithin("/test", "/test/a/b.txt")).toBe(true);
  });

  test("matches whole segments only", () => {
    expect(isWithin("/test", "/testing")).toBe(false);
    expect(isWithin("/test", "/testing/a")).toBe(false);
  });

  test("ignores trailing slashes on either side", () => {
    expect(isWithin("/test/", "/test")).toBe(true);
    expect(isWithin("/test", "/test/")).toBe(true);
    expect(isWithin("/test/", "/test/a")).toBe(true);
  });

  test("everything absolute is within the root", () => {
    expect(isWithin("/", "/")).toBe(true);
    expect(isWithin("/", "/a/b")).toBe(true);
  });

  test("a parent is not within its child", () => {
    expect(isWithin("/test/a", "/test")).toBe(false);
  });
});

describe("parentOf", () => {
  test("drops the last segment", () => {
    expect(parentOf("/a/b/c")).toBe("/a/b");
    expect(parentOf("/a/b/c/")).toBe("/a/b");
  });

  test("a top-level path's parent is the root", () => {
    expect(parentOf("/a")).toBe("/");
  });

  test("the root is its own parent", () => {
    expect(parentOf("/")).toBe("/");
  });
});
