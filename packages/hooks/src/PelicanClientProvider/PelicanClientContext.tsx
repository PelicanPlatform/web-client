"use client";

import { createContext, Dispatch, SetStateAction } from "react";
import { Federation, Namespace, Collection, ObjectList, ObjectListing, UrlType } from "@pelicanplatform/web-client";
import {DownloadProgress} from "../types";

export interface PelicanClientContextValue {

  // Config pass through
  enableAuth: boolean;

  // Metadata state
  loading: boolean;
  error: string | null;
  authorizationRequired: boolean;
  authorized: boolean;
  /** Signed in with a valid token, but its scopes grant no storage access (no collections
   *  can be derived). Distinct from "not logged in" — surface it instead of a login prompt. */
  authenticatedNoAccess: boolean;
  /** True once page auth-state has been reconciled against the service worker at least once. */
  authReconciled: boolean;
  /** Namespace prefixes whose issuer's OIDC configuration could not be discovered on this page
   *  load. There is nothing to sign in to for these, so callers should not wait on a login. */
  oidcUnavailable: string[];
  downloadsInProgress: Record<string, DownloadProgress>;

  // Metadata management
  setError: (error: string | null) => void;

  // Current URL parsing
  objectUrl: string;
  federationHostname: string | null;
  objectPath: string | null;

  // Resolved metadata
  federation: Federation | null;
  namespace: Namespace | null;
  collections: Collection[];

  // Core metadata function
  ensureMetadata: (targetObjectUrl: string, urlType: UrlType) => Promise<{
    federation: Federation;
    namespace: Namespace | null
  }>;

  // Action handlers
  /** List a directory, with a status saying why when there are no objects to show. */
  getObjectListing: (targetObjectUrl?: string, forceRefresh?: boolean) => Promise<ObjectListing>;
  /** The objects from getObjectListing alone: empty for any reason, not just an empty directory. */
  getObjectList: (targetObjectUrl?: string, forceRefresh?: boolean) => Promise<ObjectList[]>;
  invalidateObjectListCache: (targetObjectUrl?: string) => void;
  handleDownload: (downloadObjectUrl: string) => Promise<void>;
  /** Cancel/abort an in-flight download by id (page-side abort or SW cancel). */
  cancelDownload: (id: string) => void;
  handleUpload: (file: File, uploadObjectUrl?: string) => Promise<void>;
  handleLogin: () => Promise<void>;
  /** Attempt a non-interactive login (no redirect). Resolves true on success, false when it
   *  can't be attempted; rejects when interaction is required (caller falls back to handleLogin). */
  handleSilentLogin: () => Promise<boolean>;
  /** Swap the current namespace's token for a fresh one with a silent login, or drop it if
   *  that fails. Resolves true when a fresh token was stored. Use it after a change that
   *  grants new access, such as being added to a collection. */
  refreshAuthorization: () => Promise<boolean>;
  /** False while refreshOnMount is renewing a token held from before this mount; consumers
   *  should not show or use the current namespace's access until it is true. */
  authRefreshed: boolean;

  // URL management
  setObjectUrl: Dispatch<SetStateAction<string>>;
}

export const PelicanClientContext = createContext<PelicanClientContextValue | null>(null);

PelicanClientContext.displayName = "PelicanClientContext";