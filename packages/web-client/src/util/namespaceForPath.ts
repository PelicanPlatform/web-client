/**
 * The longest of `prefixes` that `path` lies under, or undefined when it lies under none.
 *
 * A path lies under a prefix when it is the prefix itself or continues it past a "/": `/test`
 * covers `/test` and `/test/a`, but not `/testing`. When prefixes nest, the longest wins, so
 * `/test/data/x` belongs to `/test/data` rather than `/test`.
 *
 * On an Origin, which namespace a path belongs to follows from the path alone, so this is the one
 * place that answers it; anything that guesses from what was browsed before can go stale.
 */
export default function namespaceForPath(path: string, prefixes: Iterable<string>): string | undefined {
  let best: string | undefined;
  for (const prefix of prefixes) {
    const base = prefix.endsWith("/") ? prefix.slice(0, -1) : prefix;
    const under = path === prefix || path === base || path.startsWith(base + "/");
    if (under && (best === undefined || prefix.length > best.length)) {
      best = prefix;
    }
  }
  return best;
}
