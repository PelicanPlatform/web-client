import { Federation, Namespace, ObjectList } from "../types";
import { parseObjectUrl, resolveDataUrl } from "./";
import { buildAuthHeaders, assertAuthorized } from "./authorization";
import { parseWebDavXmlToJson } from "../util";
import { NotFoundError } from "../errors";

/**
 * List the objects in a directory, including the directory itself.
 *
 * @throws NotFoundError when the directory does not exist
 * @throws UnauthenticatedError when listing it needs a login
 * @throws UnauthorizedError when the token held does not allow listing it
 */
export const listExisting = async (collectionUrl: string, federation: Federation, namespace?: Namespace): Promise<ObjectList[]> => {
    const { objectPath } = parseObjectUrl(collectionUrl);

    // Resolve to the concrete origin/collections endpoint, then PROPFIND it directly — the
    // director's cross-origin redirect strips Authorization and Safari mishandles it for PROPFIND.
    const collectionEndpoint = await resolveDataUrl(federation, objectPath, "PROPFIND");

    const { headers, token } = await buildAuthHeaders(federation, namespace, { Depth: "1" });
    const response = await fetch(collectionEndpoint, { method: "PROPFIND", headers });

    if (response.status === 200 || response.status === 207) {
        return parseWebDavXmlToJson(await response.text());
    }
    assertAuthorized(response, token);
    if (response.status === 404) {
        throw new NotFoundError(`No directory at ${objectPath}`);
    }
    throw new Error(`Could not get object: ${response.status} ${response.statusText}`);
};

/** As listExisting, but a directory that does not exist lists as empty. */
const list = async (collectionUrl: string, federation: Federation, namespace?: Namespace): Promise<ObjectList[]> => {
    try {
        return await listExisting(collectionUrl, federation, namespace);
    } catch (e) {
        if (e instanceof NotFoundError) return [];
        throw e;
    }
};

export default list;
