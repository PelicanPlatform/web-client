export type ObjectPrefixStore = Record<string, { federation: string; namespace: string } | undefined>;

export interface FederationStore {
    [hostname: string]: Federation;
}

export interface Namespace {
    prefix: string;
    token?: Token;
    clientSecret?: string;
    clientId?: string;
    oidcConfiguration?: OidcConfiguration;
    /** Whether reads require a token. Known up-front in Origin-local mode; otherwise the
     *  server enforces it and the UI reacts to a 401/403. */
    requireToken?: boolean;
}

export interface AuthorizationClient {
    clientId: string;
    /** Absent for public clients (e.g. `pelican-public-client`), which rely on PKCE. */
    clientSecret?: string;
}

export interface Token {
    /**
     * The raw access-token JWT. Present only transiently; in the service-worker auth
     * model the JWT lives solely in SW memory and the page holds the claims below
     * (scope/exp/…) without `value`. Treat as optional on the page side.
     */
    value?: string;
    iss: string;
    sub: string;
    aud: string;
    exp: number;
    iat: number;
    scope: string;
}

export interface FederationConfiguration {
    director_endpoint?: string;
    namespace_registration_endpoint?: string;
    jwks_uri?: string;
    /**
     * Origin-local mode: `director_endpoint` points directly at the Origin's data endpoint —
     * there is no director, so requests skip `?redirect=false` resolution entirely.
     */
    local_origin?: boolean;
}

export interface OidcConfiguration {
    issuer: string;
    authorization_endpoint?: string;
    token_endpoint?: string;
    registration_endpoint?: string;
    jwks_uri: string;
}

export interface Federation {
    hostname: string;
    configuration: FederationConfiguration;
    namespaces: Record<string, Namespace>;
}

export interface DirectorNamespaceMetadata {
    issuer: string;
    namespace: {
        namespace: string;
        requireToken: boolean;
        collectionUrl: string;
    };
    tokenGeneration: {
        issuer: string;
        maxScopeDepth: number;
        strategy: string;
        basePath: string;
    };
}

export interface QueuedRequest {
    objectUrl: string;
    federationHostname: string;
    path: string;
    namespace: string;
    type: "GET" | "PUT" | "PROPFIND";
    createdAt: number;
}

export interface TokenSuccessResponse {
    access_token: string;
    refresh_token: string;
    expires_in: number;
    scope: string;
    id_token: string;
}

export interface ObjectList {
    href: string;
    getcontentlength: number;
    getlastmodified: string;
    resourcetype: string;
    /** Whether this is a directory, which WebDAV calls a collection. Unrelated to `Collection`. */
    iscollection: boolean;
    executable: string;
    status: string;
}

/**
 * Why a listing holds what it holds:
 *  - `ok`: the directory was listed; no objects means it is empty
 *  - `login-required`: listing it needs a login
 *  - `forbidden`: signed in, but the token does not allow listing it
 *  - `not-found`: there is no directory at that path
 *  - `unknown-namespace`: the path is in none of the namespaces this client serves
 *  - `error`: the request failed
 */
export type ObjectListingStatus = "ok" | "login-required" | "forbidden" | "not-found" | "unknown-namespace" | "error";

/** The outcome of listing a directory. `objects` is empty unless `status` is `ok`. */
export interface ObjectListing {
    status: ObjectListingStatus;
    objects: ObjectList[];
}

export interface DynamicClientPayload {
    redirect_uris: string[];
    token_endpoint_auth_method: string;
    grant_types: string[];
    response_types: string[];
    client_name: string;
    scope: string;
}

export type TokenPermission = `storage.read:${string}` | `storage.create:${string}` | `storage.modify:${string}`;

export type CollectionPermission = 'create' | 'modify' | 'read';

/**
 * A collection as an Origin defines it: a path access is granted on, here through a token's
 * storage scopes. The directories inside it are not collections themselves.
 */
export interface Collection {
    href: string;
    objectPath: string;
    permissions: CollectionPermission[];
}

export type UrlType = "collection" | "object";
