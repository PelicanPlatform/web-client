"use client";

import { createContext, ReactNode, useContext, useEffect, useRef, useState } from "react";
import { Box, FormControl, InputLabel, MenuItem, Select, SelectChangeEvent, Skeleton } from "@mui/material";
import {
  OriginNamespaceConfig,
  PelicanClientProvider,
  usePelicanClient,
} from "@pelicanplatform/hooks";
import { namespaceForPath } from "@pelicanplatform/web-client";

import AuthenticatedClient from "../AuthenticatedClient";

export interface OriginClientProviderProps {
  /** Base URL of the Origin's data (XRootD) endpoint, e.g. `https://origin.example.org:8443`. */
  originBaseUrl: string;
  /**
   * Stable internal key used in object URLs and service-worker token routing — not a network
   * target. Defaults to the host (incl. port) of `originBaseUrl`. Only set this when `originBaseUrl`
   * is relative (e.g. a same-origin proxy path) or you need a key independent of the data URL.
   */
  originHost?: string;
  /** Namespaces served by the Origin, with their issuers. */
  namespaces: OriginNamespaceConfig[];
  /** Namespace prefix to open initially. Defaults to the first supplied namespace. */
  initialPrefix?: string;
  /**
   * A path inside one of the namespaces to open initially, such as a collection's directory.
   * Takes precedence over `initialPrefix`. The client starts there, so a login it starts on the
   * way carries this location through the issuer and returns to it.
   */
  initialPath?: string;
  /** Whether to enable authentication features. Defaults to true. */
  enableAuth?: boolean;
  /** OAuth client id used for every issuer (a public, PKCE-only client). */
  publicClientId?: string;
  /**
   * Renew a token held from before this mount before the browser uses it, so access granted
   * since (being added to a collection, say) shows up, and a token whose session has ended is
   * dropped. To pick up a sign-in or sign-out on the host page, remount the provider (give it a
   * `key` that follows the signed-in user). Defaults to true.
   */
  refreshOnMount?: boolean;
  /**
   * The page laid out inside the client's context: OriginClientBody wherever the browser goes,
   * and anything else that reads or moves the browser with usePelicanClient.
   */
  children: ReactNode;
}

export interface OriginClientBodyProps {
  /**
   * Redirect to the issuer to log in automatically as soon as the active namespace is ready
   * and the user isn't already authorized. Defaults to true. Fires at most once per namespace
   * per tab session, so a failed/declined login won't loop.
   */
  autoLogin?: boolean;
}

export type OriginClientProps = Omit<OriginClientProviderProps, "children"> & OriginClientBodyProps;

/** What OriginClientBody needs from its OriginClientProvider. */
const OriginClientConfigContext = createContext<{ host: string; namespaces: OriginNamespaceConfig[] } | null>(null);

/** The prefix of the namespace the path is in, or undefined when it is in none of them. */
const prefixAt = (path: string | null, namespaces: OriginNamespaceConfig[]) =>
  path ? namespaceForPath(path, namespaces.map((ns) => ns.prefix)) : undefined;

/**
 * Auto-login gate.
 *
 * When `enabled`, kicks off the authorization-code flow as soon as the active namespace's OIDC
 * config is ready and the user isn't authorized — and shows a loading state (instead of the
 * login UI) until auth is established, so the login page never flashes before the redirect.
 *
 * It reveals `children` once auth has *settled* for the active namespace, so it never spins
 * forever: settled = authorized, OR we returned from the issuer and the exchange didn't produce
 * a token, OR login threw.
 *
 * It does not attempt a login at all, and reveals `children` straight away, for a path outside
 * every supplied namespace, or a namespace that is readable without a token
 * (`requireToken: false`) or whose issuer could not be discovered:
 * there is nothing to sign in for, and waiting would only hold the skeleton until the safety
 * timeout.
 *
 * State is per-namespace and per-page-load (resets on reload), which both prevents a redirect
 * loop within one load and lets a fresh load re-attempt after the SW lost its token.
 */
function OriginAutoLoginGate({
  enabled,
  namespaces,
  children,
}: {
  enabled: boolean;
  namespaces: OriginNamespaceConfig[];
  children: React.ReactNode;
}) {
  const {
    enableAuth, authorized, authenticatedNoAccess, authReconciled, oidcUnavailable, namespace, objectPath, loading,
    handleLogin, handleSilentLogin,
  } = usePelicanClient();

  // The namespace being opened, from the supplied config rather than the provider's resolved
  // `namespace`, which lags a namespace switch until its metadata loads.
  const targetPrefix = prefixAt(objectPath, namespaces);
  const target = namespaces.find((ns) => ns.prefix === targetPrefix);
  // Once resolved, the provider's view wins: it marks a namespace token-required when the server
  // refuses a read the config said was public.
  const targetRequiresToken =
    (namespace && target && namespace.prefix === target.prefix ? namespace.requireToken : target?.requireToken) ?? true;
  // Nothing to sign in for: the path is in none of the supplied namespaces, the namespace is
  // readable without a token, or its issuer could not be discovered. In each case waiting on a login
  // would only hold the skeleton until the safety timeout.
  const skip = target ? !targetRequiresToken || oidcUnavailable.includes(target.prefix) : !!objectPath;

  const active = enabled && enableAuth && !skip;
  // Holding a valid token counts as auth having settled, even when its scopes grant no storage
  // access — the client's no-access page takes it from there. Without this the gate would wait
  // on `authorized`, which never flips for such a token, until the safety timeout.
  const hasToken = authorized || authenticatedNoAccess;

  const started = useRef<Set<string>>(new Set()); // prefixes with a login attempt that has not produced a token
  // Whether this load is a return from the interactive redirect. Captured during the first render,
  // before any effect runs: the provider's useAuthExchange strips ?code from the URL in its first
  // effect, which (as a parent effect) runs before this gate ever sees `authReconciled` true.
  const sawCode = useRef<boolean | null>(null);
  if (sawCode.current === null) {
    sawCode.current = typeof window !== "undefined" && !!new URLSearchParams(window.location.search).get("code");
  }
  const [settled, setSettled] = useState<Set<string>>(new Set());
  const markSettled = (prefix: string) =>
    setSettled((prev) => (prev.has(prefix) ? prev : new Set(prev).add(prefix)));

  const prefix = namespace?.prefix;

  useEffect(() => {
    // The redirect return is resolved once a token lands; later namespace switches auto-login normally.
    if (hasToken) {
      sawCode.current = false;
      // Allow another login if this token is later dropped, as when the session ends.
      if (prefix) started.current.delete(prefix);
    }
    if (!active || hasToken || !prefix) return;
    if (settled.has(prefix)) return;
    // Don't trust cached auth until the SW reconcile has run once — otherwise a stale token races
    // us and briefly renders the viewer.
    if (!authReconciled) return;

    // Returned from the interactive redirect: while useAuthExchange is exchanging the code
    // (`loading`), stay on the skeleton and don't start another login. Once it has finished and
    // we still hold no token → reveal the UI.
    if (sawCode.current) {
      if (loading) return;
      console.log("[Pelican AutoLogin] interactive login did not authenticate", prefix);
      sawCode.current = false;
      markSettled(prefix);
      return;
    }
    // Wait for metadata / OIDC discovery to settle. `namespace` can lag a render behind `loading`
    // flipping false, so also wait for the config rather than settling early.
    if (loading || !namespace?.oidcConfiguration) return;

    // Kick off the silent→redirect attempt exactly once. Crucially, stay on the skeleton for the
    // whole attempt: we either become authorized (→ children) or navigate away on the redirect.
    // Never reveal here, or the client would flash (and fire failing requests) mid-attempt.
    if (started.current.has(prefix)) return;
    started.current.add(prefix);

    (async () => {
      try {
        if (await handleSilentLogin()) {
          console.log("[Pelican AutoLogin] silent login succeeded for", prefix);
          return; // token stored → `hasToken` flips → children (viewer or no-access page), no flash
        }
        console.log("[Pelican AutoLogin] silent unavailable; redirecting for", prefix);
      } catch (e) {
        console.log("[Pelican AutoLogin] silent needs interaction; redirecting for", prefix, (e as { reason?: string })?.reason ?? e);
      }
      try {
        await handleLogin(); // full-page redirect — navigates away, skeleton stays until then
      } catch (e) {
        console.error("[Pelican AutoLogin] redirect login failed:", e);
        markSettled(prefix);
      }
    })();
  }, [active, hasToken, authReconciled, prefix, loading, namespace, handleLogin, handleSilentLogin, settled]);

  // Safety net: never trap the user on a spinner if something unforeseen hangs (incl. the
  // namespace never resolving, when `prefix` stays undefined). Re-arms whenever the active
  // namespace changes so switching gets a fresh window.
  const [forceReveal, setForceReveal] = useState(false);
  useEffect(() => {
    setForceReveal(false);
    if (!active || hasToken) return;
    const t = setTimeout(() => setForceReveal(true), 15000);
    return () => clearTimeout(t);
  }, [active, hasToken, prefix]);

  // Hold the skeleton until auth is settled. Children show only when we *confidently* hold a
  // token (after the SW reconcile, so a stale cached token can't flash the viewer) — authorized,
  // or signed in without storage access — or we've settled to an unauthenticated UI, or the
  // safety timeout fired.
  const isSettled = forceReveal || (prefix ? settled.has(prefix) : false);
  const showLoader = active && !isSettled && !(authReconciled && hasToken);
  if (showLoader) {
    return <OriginClientSkeleton />;
  }

  return <>{children}</>;
}

/**
 * Minimal skeleton standing in for the namespace selector + viewer while sign-in settles. Sign-in
 * is usually fast, so this just avoids a layout pop rather than announcing "Signing in…".
 */
function OriginClientSkeleton() {
  return (
    <Box>
      <Skeleton variant="rounded" height={56} sx={{ mb: 2 }} />
      <Skeleton variant="rounded" height={350} />
    </Box>
  );
}

/**
 * A namespace picker wired to the Origin-local client. Mirrors the federation UI's
 * selector but is seeded from the supplied namespaces instead of a federation listing.
 */
function OriginNamespaceSelector({ originHost, namespaces }: { originHost: string; namespaces: OriginNamespaceConfig[] }) {
  const { objectPath, setObjectUrl } = usePelicanClient();

  const handleChange = (event: SelectChangeEvent<string>) => {
    const selected = namespaces.find((ns) => ns.prefix === event.target.value);
    if (!selected) return;
    // Drop any ?url= deep link when switching namespaces so we land at the namespace root.
    const params = new URLSearchParams(window.location.search);
    params.delete("url");
    const search = params.toString();
    window.history.replaceState({}, "", search ? `?${search}` : window.location.pathname);
    setObjectUrl(`pelican://${originHost}${selected.prefix}`);
  };

  // Blank when the browser is in none of them, so that any of them can be picked.
  const value = prefixAt(objectPath, namespaces) ?? "";

  return (
    <FormControl fullWidth>
      <InputLabel>Select Namespace</InputLabel>
      <Select value={value} label="Select Namespace" onChange={handleChange}>
        {namespaces.map((ns) => (
          <MenuItem key={ns.prefix} value={ns.prefix}>
            {ns.prefix}
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
}

/**
 * The context an Origin-local client runs in. Holds the client's state, so anything rendered
 * inside it can follow and move the browser with usePelicanClient (`objectPath`,
 * `setObjectUrl`), such as a list of collections beside it. Render OriginClientBody inside it
 * where the browser should go; OriginClient is the two together.
 */
export function OriginClientProvider({
  originBaseUrl,
  originHost,
  namespaces,
  initialPrefix,
  initialPath,
  enableAuth = true,
  publicClientId,
  refreshOnMount = true,
  children,
}: OriginClientProviderProps) {
  // Stable internal key for object URLs / SW token routing. Defaults to the data endpoint's host;
  // callers only pass `originHost` when `originBaseUrl` is relative or they want a custom key.
  const host = originHost ?? new URL(originBaseUrl).host;
  const startPath = initialPath ?? initialPrefix ?? namespaces[0]?.prefix;
  const initialObjectUrl = startPath ? `pelican://${host}${startPath}` : "";

  return (
    <PelicanClientProvider
      localOnly
      enableAuth={enableAuth}
      originHost={host}
      originBaseUrl={originBaseUrl}
      namespaces={namespaces}
      publicClientId={publicClientId}
      initialObjectUrl={initialObjectUrl}
      refreshOnMount={refreshOnMount}
    >
      <OriginClientConfigContext.Provider value={{ host, namespaces }}>{children}</OriginClientConfigContext.Provider>
    </PelicanClientProvider>
  );
}

/**
 * The browser itself: the sign-in gate, the namespace selector and the file browser. Must be
 * rendered inside an OriginClientProvider.
 *
 * It never shows a Login button: signing in is left to the host page (see the note where
 * AuthenticatedClient is rendered below).
 */
export function OriginClientBody({ autoLogin = true }: OriginClientBodyProps) {
  const config = useContext(OriginClientConfigContext);
  if (!config) {
    throw new Error("OriginClientBody must be rendered inside an OriginClientProvider");
  }
  const { host, namespaces } = config;
  const { authRefreshed, objectPath } = usePelicanClient();

  // Hold everything until a token from before this mount has been renewed or dropped, so the
  // browser never lists with one that is out of date.
  if (!authRefreshed) {
    return <OriginClientSkeleton />;
  }

  return (
    <OriginAutoLoginGate enabled={autoLogin} namespaces={namespaces}>
      {/* Inside the only namespace there is nothing to choose; from outside it, this leads in. */}
      {(namespaces.length > 1 || !prefixAt(objectPath, namespaces)) && (
        <Box mb={2}>
          <OriginNamespaceSelector originHost={host} namespaces={namespaces} />
        </Box>
      )}
      {/* The host page owns sign-in: an Origin's web UI logs the user in itself, and that
          login is what authorizes this client (silently, via autoLogin). A Login button here
          would start a second, separate login, so it is never offered. */}
      <AuthenticatedClient showLogin={false} />
    </OriginAutoLoginGate>
  );
}

/**
 * Drop-in client for a UI hosted on (or alongside) a single Pelican Origin. Keeps every
 * call local to the Origin — no federation/director discovery — by supplying namespaces and
 * their issuers directly. Reuses the same data, auth, and service-worker layer as the
 * federation client.
 *
 * It is OriginClientProvider with OriginClientBody inside; use those directly to put other
 * components in the client's context.
 */
export function OriginClient({ autoLogin = true, ...providerProps }: OriginClientProps) {
  return (
    <OriginClientProvider {...providerProps}>
      <OriginClientBody autoLogin={autoLogin} />
    </OriginClientProvider>
  );
}

export default OriginClient;
