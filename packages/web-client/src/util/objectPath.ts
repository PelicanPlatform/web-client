/**
 * Helpers for object paths such as `/namespace/dir/object.txt`.
 *
 * Collections arrive both with and without a trailing slash (a PROPFIND names a collection
 * `/a/b/`, a URL usually `/a/b`), so these treat the two forms as the same collection.
 */

/** Drops trailing slashes: `/a/b/` and `/a/b` name the same collection. The root stays `/`. */
export function normalizePath(path: string): string {
  return path.replace(/\/+$/, "") || "/";
}

/**
 * Whether `path` is `parent` itself or lies below it. Matches whole segments only: `/test`
 * covers `/test` and `/test/a`, but not `/testing`. A trailing slash on either side is ignored.
 */
export function isWithin(parent: string, path: string): boolean {
  const base = normalizePath(parent);
  const target = normalizePath(path);
  return base === "/" ? target.startsWith("/") : target === base || target.startsWith(`${base}/`);
}

/** The collection holding `path`: `/a/b/c` gives `/a/b`, `/a` gives `/`, and `/` gives `/`. */
export function parentOf(path: string): string {
  const target = normalizePath(path);
  return target.slice(0, target.lastIndexOf("/")) || "/";
}
