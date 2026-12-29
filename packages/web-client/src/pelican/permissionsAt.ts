import { CollectionPermission, Namespace } from "../types";
import { isWithin, normalizePath } from "../util/objectPath";
import getTokenCollections from "./getTokenCollections";
import verifyToken from "./verifyToken";

/**
 * What the namespace's token allows at an object path, such as `/namespace/dir`: the union of
 * the permissions of every collection the path is in. Empty without a valid token.
 */
const permissionsAt = (namespace: Namespace, objectPath: string): CollectionPermission[] => {
    if (!verifyToken(namespace.token)) return [];
    const root = namespace.prefix.replace(/\/$/, "");
    const found = new Set<CollectionPermission>();
    for (const collection of getTokenCollections(namespace)) {
        if (isWithin(normalizePath(`${root}${collection.href}`), objectPath)) {
            collection.permissions.forEach((p) => found.add(p));
        }
    }
    return Array.from(found);
};

export default permissionsAt;
