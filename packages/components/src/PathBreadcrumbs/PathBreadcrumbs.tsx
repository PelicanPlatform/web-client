"use client";

import { Breadcrumbs, Link, Typography } from "@mui/material";
import { isWithin, normalizePath } from "@pelicanplatform/web-client";
import { useMemo } from "react";

export interface PathBreadcrumbsProps {
  /** The highest path shown, such as a namespace prefix (`/test`). Drawn in bold as the first crumb. */
  rootPath: string;
  /** The current path, at or below `rootPath`. Its segments below the root follow the root. */
  path: string;
  /**
   * Called with the full path of the crumb clicked: `rootPath` for the root, otherwise the root
   * followed by the segments up to the crumb. Without it the crumbs are plain text.
   */
  onClick?: (path: string) => void;
}

interface Crumb {
  label: string;
  path: string;
}

/** The crumbs for `path`: the root, then one per segment below it. */
function crumbsFor(rootPath: string, path: string): Crumb[] {
  const root = normalizePath(rootPath);
  const target = normalizePath(path);
  const crumbs: Crumb[] = [{ label: root, path: root }];
  if (target === root || !isWithin(root, target)) return crumbs;

  let at = root === "/" ? "" : root;
  for (const segment of target.slice(at.length + 1).split("/")) {
    at = `${at}/${segment}`;
    crumbs.push({ label: segment, path: at });
  }
  return crumbs;
}

/**
 * The current path as breadcrumbs: **root** / directory / directory. Every crumb but the
 * current one is a link when `onClick` is given.
 */
function PathBreadcrumbs({ rootPath, path, onClick }: PathBreadcrumbsProps) {
  const crumbs = useMemo(() => crumbsFor(rootPath, path), [rootPath, path]);

  return (
    <Breadcrumbs
      aria-label="Current path"
      separator="/"
      // Size the list items and separator to the crumbs' own text rather than the inherited font.
      // Set on the list itself: a theme with responsive font sizes overrides it on the root.
      sx={{ "& .MuiBreadcrumbs-ol": { typography: "body2" }, "& .MuiBreadcrumbs-separator": { mx: 0.5 } }}
    >
      {crumbs.map((crumb, index) => {
        const fontWeight = index === 0 ? "bold" : undefined;
        const current = index === crumbs.length - 1;
        if (current || !onClick) {
          return (
            <Typography
              key={crumb.path}
              variant="body2"
              color={current ? "text.primary" : "text.secondary"}
              fontWeight={fontWeight}
              aria-current={current ? "location" : undefined}
            >
              {crumb.label}
            </Typography>
          );
        }
        return (
          <Link
            key={crumb.path}
            component="button"
            variant="body2"
            underline="hover"
            color="inherit"
            fontWeight={fontWeight}
            // A block, like the static crumbs, so both sit on the same line instead of the
            // button's inline-block `vertical-align: middle` pushing it down.
            sx={{ display: "block" }}
            onClick={() => onClick(crumb.path)}
          >
            {crumb.label}
          </Link>
        );
      })}
    </Breadcrumbs>
  );
}

export default PathBreadcrumbs;
