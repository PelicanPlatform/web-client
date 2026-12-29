"use client";

import {Alert, Badge, Box, Button, IconButton, Paper, Skeleton, Snackbar, Typography } from "@mui/material";
import {ReactNode, useCallback, useEffect, useMemo, useRef, useState} from "react";

import ClientMetadata from "../ClientMetadata";
import ObjectUpload, { ObjectUploadRef } from "../ObjectUpload";
import ObjectView from "../ObjectView";
import CollectionView from "../CollectionView";
import {ObjectListing, ObjectListingStatus, parseObjectUrl, permissionsAt, verifyToken} from "@pelicanplatform/web-client";
import { UploadFile, List, CreateNewFolderOutlined, Login } from "@mui/icons-material";
import AddDirectoryButton from "../AddDirectoryButton";
import {usePelicanClient} from "@pelicanplatform/hooks";
import {DownloadManager} from "../DownloadManager";

export interface AuthenticatedClientProps {
  /**
   * Whether to offer the in-client Login buttons. Defaults to true. Turn it off when the host
   * page signs the user in itself (for example an Origin's web UI, whose login also authorizes
   * the client), where a second login inside the client would only confuse.
   */
  showLogin?: boolean;
}

/** What to tell the user when a listing has nothing to show, other than an empty directory. */
const LISTING_MESSAGES: Record<Exclude<ObjectListingStatus, "ok" | "login-required">, string> = {
  "forbidden": "You don't have permission to view this directory.",
  "not-found": "This directory doesn't exist.",
  "unknown-namespace": "This location isn't available. It may not exist, or you may need to sign in to view it.",
  "error": "This directory could not be loaded.",
};

/**
 * Inner component that uses the context
 */
function AuthenticatedClient({ showLogin = true }: AuthenticatedClientProps = {}) {

  const {
    enableAuth,
    error,
    setError,
    objectUrl,
    setObjectUrl,
    collections,
    loading,
    authorizationRequired,
    authorized,
    authenticatedNoAccess,
    handleLogin,
    handleDownload,
    handleUpload,
    federation,
    namespace,
    getObjectListing,
    refreshAuthorization,
    downloadsInProgress
  } = usePelicanClient();

  const uploadRef = useRef<ObjectUploadRef>(null);

  // null until the first listing settles.
  const [listing, setListing] = useState<ObjectListing | null>(null);
  const objectList = listing?.objects ?? [];
  const [listLoading, setListLoading] = useState<boolean>(false);
  const [muteError, setMuteError] = useState<boolean>(true);

  const [showCollections, setShowCollections] = useState<boolean>(false);
  const [highlightCollections, setHighlightCollections] = useState<boolean>(false);

  // Identifies the token in use, so a listing refused for want of one is retried when it arrives.
  const token = namespace?.token;
  const tokenKey = token ? `${token.iat}:${token.exp}:${token.scope}` : "";

  // The objectUrl whose objects are on screen, if any.
  const shownUrl = useRef<string | null>(null);

  // Single source of truth: refetch the listing whenever the active objectUrl changes — whether
  // from the namespace selector, a deep link, exploring into a folder, or any consumer calling
  // setObjectUrl — or the token does. Navigation handlers below only need to setObjectUrl; this
  // effect does the fetch and mirrors the URL to ?url for deep-linking. The cancelled guard drops
  // a stale in-flight result if the user switches again before it resolves. A listing already on
  // screen stays there while it is reloaded for a renewed token.
  useEffect(() => {
    if (!objectUrl) return;
    let cancelled = false;
    (async () => {
      setListLoading(shownUrl.current !== objectUrl);
      const params = new URLSearchParams(window.location.search);
      params.set("url", objectUrl);
      window.history.replaceState(null, "", `?${params.toString()}`);
      const result = await getObjectListing(objectUrl, false);
      if (cancelled) return;
      shownUrl.current = result.status === "ok" ? objectUrl : null;
      setListing(result);
      setListLoading(false);
    })();
    return () => { cancelled = true; };
  }, [objectUrl, getObjectListing, tokenKey]);

  // An expired token allows nothing, which is not the same as a token that lacks permission: get a
  // fresh one instead of reporting what this one can't do. If that fails the token is dropped,
  // leaving the signed-out view.
  const signInExpired = enableAuth && !!namespace?.requireToken && !!token && !verifyToken(token);
  const prefix = namespace?.prefix;
  const [renewingPrefix, setRenewingPrefix] = useState<string | null>(null);
  useEffect(() => {
    if (!signInExpired || !prefix) return;
    setRenewingPrefix(prefix);
    refreshAuthorization()
      .catch((e) => console.warn("Renewing an expired token failed:", e))
      .finally(() => setRenewingPrefix((p) => (p === prefix ? null : p)));
    // refreshAuthorization changes with the location; one renewal per expiry is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signInExpired, prefix]);
  const renewing = !!prefix && renewingPrefix === prefix;

  // The collections list is opened over one location; moving elsewhere, from here or from the
  // host page, closes it.
  useEffect(() => setShowCollections(false), [objectUrl]);

  // On mount, seed objectUrl from a ?url deep link if present; the effect above does the fetching.
  useEffect(() => {
    const urlFromAddress = new URLSearchParams(window.location.search).get("url");
    if (urlFromAddress && urlFromAddress !== objectUrl) {
      setObjectUrl(urlFromAddress);
    }
    setMuteError(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // On mount ask if we can send notifications, this is needed to show notifications for downloads in progress
  useEffect(() => {
    if (Notification.permission === "default") {
      Notification.requestPermission();
    }
  }, []);

  // Wrap handleUpload to refresh object list after successful upload
  const handleUploadWithRefresh = useCallback(async (file: File) => {
    await handleUpload(file);
    // Refresh the object list after successful upload
    setListing(await getObjectListing(objectUrl, true));
  }, [handleUpload, getObjectListing, objectUrl]);

  const directoryPath = useMemo(() => {
    // If no namespace this can't be determined
    if (!namespace) return undefined;
    try {
      const {objectPath} = parseObjectUrl(objectUrl);
      return objectPath.replace(namespace.prefix, "")
    } catch {}
  }, [namespace, objectUrl]);

  // What the token allows at the current path.
  const permissions = useMemo(() => {
    if (!namespace) return [];
    try {
      return permissionsAt(namespace, parseObjectUrl(objectUrl).objectPath);
    } catch {
      return [];
    }
  }, [namespace, objectUrl]);
  const canWrite = permissions.includes("create") || permissions.includes("modify");

  // On a require-token namespace, listing is only possible inside a collection the token
  // grants read on. Outside every one of them (e.g. the namespace root right after login) the
  // listing can't succeed, so the collections list is shown instead — unless the token allows
  // uploading here, where leaving would take that away.
  const listable = !namespace?.requireToken || !enableAuth || permissions.includes("read");
  const uploadOnly = !listable && canWrite;
  const atNamespaceRoot = !directoryPath || directoryPath === "/";

  // Flag the collections the token grants on the collections toggle.
  useEffect(() => {
    if (!namespace || !federation) return;
    if (collections.length > 0) {
      setHighlightCollections(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collections]);

  return (
    <Box {...(uploadRef.current?.dragHandlers ?? {})}>
      <Box
        width={"100%"}
        sx={{
          display: {
            xs: "block",
            md: "flex",
          },
        }}
        gap={2}
      >
        <Box display={"flex"} flexDirection={"column"} flexGrow={1}>
          {authorized && enableAuth && (
            <Box>
              <ObjectUpload
                refs={uploadRef}
                disabled={false}
                onUpload={handleUploadWithRefresh}
                currentPath={objectUrl}
              />
            </Box>
          )}
          <Box display={"flex"} gap={1} my={1} justifyContent={'space-between'}>
            <ClientMetadata
              namespace={namespace?.prefix}
              directoryPath={directoryPath}
              onNavigate={(path) => setObjectUrl(`pelican://${federation?.hostname}${path}`)}
              onUpload={!authorized ? () => uploadRef.current?.triggerFileSelect() : undefined}
            />
            <Box display={'flex'} mb={-1}>
              {authorized && enableAuth && (
                <>
                  <AddDirectoryButton
                    icon={<CreateNewFolderOutlined />}
                    onSubmit={(i) => {
                      // Ensure the input starts with a "/" and does not end with a "/"
                      if(!i.startsWith("/")) i = "/" + i;
                      if(i.endsWith("/")) i = i.slice(0, -1);
                      // Navigate; the objectUrl effect refetches the listing.
                      setObjectUrl((prev: string) => prev + i);
                    }}
                  />
                  <IconButton onClick={() => uploadRef.current?.triggerFileSelect()}>
                    <UploadFile />
                  </IconButton>
                  {collections.length > 0 && (
                    <Badge invisible={!highlightCollections} badgeContent={collections.length} color={'primary'}>
                      <IconButton
                        onClick={() => {
                          if(collections.some(c => objectUrl.startsWith(`pelican://${federation?.hostname}${namespace?.prefix}${c.href}`))) {
                            setShowCollections((x) => !x)
                          }
                        }}
                      >
                        <List />
                      </IconButton>
                    </Badge>
                  )}
                </>
              )}
              {!authorized && enableAuth && showLogin && (
                <Button endIcon={<Login />} variant="contained" size="small" sx={{mb:1}} onClick={handleLogin}>
                  {authenticatedNoAccess ? "Log in again" : "Login"}
                </Button>
              )}
            </Box>
          </Box>
          <Paper elevation={1}>
            {renewing ? (
              <Skeleton variant={"rectangular"} height={"350px"} width={"100%"} />
            ) : (showCollections || (!listable && !uploadOnly)) && authorized && enableAuth && !signInExpired ? (
              <>
                {!listable && !atNamespaceRoot && (
                  <Alert severity="warning">
                    You don&apos;t have permission to view {directoryPath}. These are the collections you can open:
                  </Alert>
                )}
                <CollectionView
                  collections={collections}
                  onExplore={(collectionPath: string) => {
                    if (!federation || !namespace) return;
                    setObjectUrl(`pelican://${federation.hostname}${namespace.prefix}${collectionPath}`);
                    setShowCollections(false);
                  }}
                />
              </>
            ) : loading || listLoading || (!!objectUrl && listing === null) ? (
              <Skeleton variant={"rectangular"} height={"350px"} width={"100%"} />
            ) : authenticatedNoAccess && objectList.length === 0 ? (
              // Signed in, but the token grants no storage access: say so explicitly instead
              // of showing the login prompt or the empty-directory screen. (If the namespace
              // is publicly readable and objects listed anyway, the listing still shows.)
              <Box
                pt={4}
                pb={4}
                px={2}
                display="flex"
                flexDirection="column"
                alignItems="center"
                justifyContent="center"
                gap={2}
                minHeight={300}
              >
                <Alert severity="warning" sx={{ maxWidth: 520 }}>
                  You are signed in, but your token does not grant access to any collections
                  {namespace?.prefix ? ` in ${namespace.prefix}` : ""}.
                  {showLogin
                    ? " Log in again to request new permissions, or contact your administrator if this keeps happening."
                    : " Contact your administrator if you expected access."}
                </Alert>
                {showLogin && (
                  <Button variant="contained" endIcon={<Login />} onClick={handleLogin}>
                    Log in again
                  </Button>
                )}
              </Box>
            ) : uploadOnly ? (
              <ListingMessage>You can upload files here, but you don&apos;t have permission to view them.</ListingMessage>
            ) : listing && listing.status !== "ok" && listing.status !== "login-required" ? (
              <ListingMessage>
                {listing.status === "not-found" && canWrite
                  ? "This path has no objects yet."
                  : LISTING_MESSAGES[listing.status]}
              </ListingMessage>
            ) : (
              <ObjectView
                objectList={objectList}
                emptyMessage={canWrite ? undefined : "This directory is empty."}
                collectionPath={directoryPath}
                onDownload={(x) => handleDownload(`pelican://${federation?.hostname}${x}`)}
                loginRequired={authorizationRequired && (!authorized || signInExpired)}
                canLogin={showLogin}
                onLoginRequest={handleLogin}
                namespace={namespace?.prefix}
                onExplore={(objectHref) => {
                  const {federationHostname} = parseObjectUrl(objectUrl);
                  setObjectUrl(`pelican://${federationHostname}${objectHref}`);
                }}
                downloadsInProgress={downloadsInProgress}
              />
            )}
          </Paper>
        </Box>
        <DownloadManager />
        <Snackbar
          open={error !== null && !muteError}
          autoHideDuration={6000}
          onClose={() => {
            setError(null);
            setMuteError(false);
          }}
        >
          <Alert severity="error">
            {error}
          </Alert>
        </Snackbar>
      </Box>
    </Box>
  );
}

/** Stands in for the listing when there is none to show. */
function ListingMessage({ children }: { children: ReactNode }) {
  return (
    <Box p={4} display="flex" alignItems="center" justifyContent="center" minHeight={300}>
      <Typography variant="h6" component="p" color="textSecondary" align="center">
        {children}
      </Typography>
    </Box>
  );
}

export default AuthenticatedClient;
