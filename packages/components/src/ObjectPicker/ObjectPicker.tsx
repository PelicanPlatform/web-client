"use client";

import { Alert, Box, Breadcrumbs, Button, Link, Paper, Skeleton, Typography } from "@mui/material";
import type { ObjectList } from "@pelicanplatform/web-client";
import { useEffect, useMemo, useRef, useState } from "react";

import ObjectView from "../ObjectView";

export interface ObjectPickerProps {
  /**
   * Lists one collection. Called with an object path such as `/ospool/ap40/data/run1`; returns
   * its entries as a WebDAV `PROPFIND` with `Depth: 1` describes them. The collection's own
   * entry, and any entry that is not inside the collection, is ignored.
   */
  listObjects: (path: string) => Promise<ObjectList[]>;
  /** The collection to open first. */
  initialPath: string;
  /** The highest collection the picker navigates to. Defaults to `initialPath`. */
  rootPath?: string;
  /** Allow more than one object to be picked. Defaults to false. */
  multiple?: boolean;
  /** Called with the picked object paths when the user confirms. */
  onPicked: (paths: string[]) => void;
  /** Called when the user cancels. Without it there is no Cancel button. */
  onCancel?: () => void;
  /** Text of the confirm button. Defaults to "Select". */
  confirmLabel?: string;
}

/** `/a/b/` and `/a/b` name the same collection. */
function normalizePath(path: string): string {
  return path.replace(/\/+$/, "") || "/";
}

function isWithin(parent: string, path: string): boolean {
  return parent === "/" ? path.startsWith("/") : path === parent || path.startsWith(`${parent}/`);
}

function parentOf(path: string): string {
  return path.slice(0, path.lastIndexOf("/")) || "/";
}

/**
 * The rows to show for `path`: its children, plus an entry for the parent collection unless
 * `path` is the root. ObjectView draws a collection with an empty getlastmodified as "..".
 */
function pickerEntries(entries: ObjectList[], path: string, root: string): ObjectList[] {
  const children = entries.filter((entry) => {
    const href = normalizePath(entry.href);
    return entry.href !== "" && href !== path && isWithin(path, href);
  });
  if (path === root) return children;
  return [
    {
      href: parentOf(path),
      getcontentlength: 0,
      getlastmodified: "",
      resourcetype: "collection",
      iscollection: true,
      executable: "",
      status: "",
    },
    ...children,
  ];
}

/**
 * Picks objects from a Pelican namespace. It holds no client or token: every listing comes
 * from `listObjects`, so the host decides how a collection is listed (directly from an origin,
 * or through its own server) and with what credentials.
 */
function ObjectPicker({
  listObjects,
  initialPath,
  rootPath,
  multiple = false,
  onPicked,
  onCancel,
  confirmLabel = "Select",
}: ObjectPickerProps) {
  const root = normalizePath(rootPath ?? initialPath);
  const start = normalizePath(initialPath);
  const [path, setPath] = useState<string>(isWithin(root, start) ? start : root);
  const [entries, setEntries] = useState<ObjectList[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<number>(0);
  const [picked, setPicked] = useState<string[]>([]);

  // Held in a ref so a host passing a new function on each render does not refetch.
  const listRef = useRef(listObjects);
  listRef.current = listObjects;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    listRef.current(path).then(
      (list) => {
        if (cancelled) return;
        setEntries(pickerEntries(list, path, root));
        setLoading(false);
      },
      (e: unknown) => {
        if (cancelled) return;
        setEntries([]);
        setError(e instanceof Error ? e.message : String(e));
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [path, root, attempt]);

  const navigate = (href: string) => {
    const target = normalizePath(href);
    if (isWithin(root, target)) setPath(target);
  };

  const toggle = (href: string) => {
    setPicked((prev) => {
      if (prev.includes(href)) return prev.filter((p) => p !== href);
      return multiple ? [...prev, href] : [href];
    });
  };

  const selected = useMemo(() => new Set(picked), [picked]);

  const crumbs = useMemo(() => {
    const below = path === root ? [] : path.slice(root === "/" ? 1 : root.length + 1).split("/");
    const trail = [{ label: root, path: root }];
    let at = root === "/" ? "" : root;
    for (const segment of below) {
      at = `${at}/${segment}`;
      trail.push({ label: segment, path: at });
    }
    return trail;
  }, [path, root]);

  return (
    <Box display="flex" flexDirection="column" gap={1}>
      <Breadcrumbs aria-label="Collection path" maxItems={6}>
        {crumbs.map((crumb, index) =>
          index === crumbs.length - 1 ? (
            <Typography key={crumb.path} color="text.primary" variant="body2">
              {crumb.label}
            </Typography>
          ) : (
            <Link
              key={crumb.path}
              component="button"
              variant="body2"
              underline="hover"
              color="inherit"
              onClick={() => navigate(crumb.path)}
            >
              {crumb.label}
            </Link>
          ),
        )}
      </Breadcrumbs>
      <Paper elevation={1}>
        {loading ? (
          <Skeleton variant="rectangular" height="350px" width="100%" />
        ) : error !== null ? (
          <Alert
            severity="error"
            action={
              <Button color="inherit" size="small" onClick={() => setAttempt((n) => n + 1)}>
                Retry
              </Button>
            }
          >
            {error}
          </Alert>
        ) : (
          <ObjectView
            objectList={entries}
            namespace={path === "/" ? undefined : path}
            onExplore={navigate}
            onSelect={toggle}
            selected={selected}
            emptyMessage="This collection is empty."
          />
        )}
      </Paper>
      <Box display="flex" alignItems="center" justifyContent="space-between" gap={1}>
        <Typography variant="body2" color="text.secondary">
          {picked.length === 0
            ? multiple
              ? "No objects selected"
              : "No object selected"
            : multiple
              ? `${picked.length} selected`
              : picked[0]}
        </Typography>
        <Box display="flex" gap={1}>
          {onCancel && (
            <Button variant="text" onClick={onCancel}>
              Cancel
            </Button>
          )}
          <Button variant="contained" disabled={picked.length === 0} onClick={() => onPicked(picked)}>
            {confirmLabel}
          </Button>
        </Box>
      </Box>
    </Box>
  );
}

export default ObjectPicker;
