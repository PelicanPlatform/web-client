import { ObjectList } from "../types";

/**
 * Parses a WebDAV XML multistatus response into a JSON array of resources.
 *
 * Servers mark a directory, a collection in WebDAV terms, with the standard `<resourcetype><collection/></resourcetype>`,
 * the `iscollection` property, or both; either one sets `iscollection`. Directory hrefs are
 * returned without a trailing slash, which only some servers send.
 */
function parseWebDavXmlToJson(xml: string): ObjectList[] {
    if (!xml || typeof xml !== "string") return [];

    const getTagText = (block: string, tag: string): string => {
        const match = block.match(new RegExp(`<(?:[^:>]+:)?${tag}[^>]*>([\\s\\S]*?)<\\/(?:[^:>]+:)?${tag}>`, "i"));
        return match ? match[1].trim() : "";
    };

    const responseBlocks = [...xml.matchAll(/<[^:>]+:response[^>]*>([\s\S]*?)<\/[^:>]+:response>/gi)].map(m => m[0]);

    return responseBlocks.map((block) => {
        const getcontentlength = Number(getTagText(block, "getcontentlength"));
        const getlastmodified = getTagText(block, "getlastmodified");
        const executable = getTagText(block, "executable");
        const status = getTagText(block, "status");

        const resourcetypeMatch = block.match(/<(?:[^:>]+:)?resourcetype[^>]*>([\s\S]*?)<\/(?:[^:>]+:)?resourcetype>/i);
        const resourcetype = resourcetypeMatch && /collection/i.test(resourcetypeMatch[1]) ? "collection" : "";
        const iscollection = resourcetype === "collection" || getTagText(block, "iscollection") === "1";

        const rawHref = getTagText(block, "href");
        const href = iscollection ? rawHref.replace(/(?!^)\/+$/, "") : rawHref;

        return { href, getcontentlength, getlastmodified, resourcetype, iscollection, executable, status };
    });
}

export default parseWebDavXmlToJson;
