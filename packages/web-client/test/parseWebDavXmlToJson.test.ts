import { describe, expect, test } from "@jest/globals";
import { parseWebDavXmlToJson } from "../src/util";

// Listing from an origin whose storage is served by Go's WebDAV handler (e.g. posixv2).
const GO_WEBDAV = `<?xml version="1.0" encoding="UTF-8"?><D:multistatus xmlns:D="DAV:"><D:response><D:href>/public/</D:href><D:propstat><D:prop><D:displayname></D:displayname><D:getlastmodified>Mon, 28 Dec 2026 20:13:07 GMT</D:getlastmodified><D:resourcetype><D:collection xmlns:D="DAV:"/></D:resourcetype></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response><D:response><D:href>/public/datasets/</D:href><D:propstat><D:prop><D:resourcetype><D:collection xmlns:D="DAV:"/></D:resourcetype><D:displayname>datasets</D:displayname><D:getlastmodified>Mon, 28 Dec 2026 20:12:57 GMT</D:getlastmodified></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response><D:response><D:href>/public/hello.txt</D:href><D:propstat><D:prop><D:displayname>hello.txt</D:displayname><D:getlastmodified>Mon, 28 Dec 2026 20:13:07 GMT</D:getlastmodified><D:resourcetype></D:resourcetype><D:getcontentlength>41</D:getcontentlength></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response></D:multistatus>`;

const xrootdResponse = (href: string, length: number, resourcetype: string, iscollection: 0 | 1) => `
<D:response xmlns:lp1="DAV:" xmlns:lp2="http://apache.org/dav/props/" xmlns:lp3="LCGDM:">
<D:href>${href}</D:href>
<D:propstat>
<D:prop>
<lp1:getcontentlength>${length}</lp1:getcontentlength>
<lp1:getlastmodified>Mon, 28 Dec 2026 20:13:07 GMT</lp1:getlastmodified>
${resourcetype}
<lp1:iscollection>${iscollection}</lp1:iscollection>
</D:prop>
<D:status>HTTP/1.1 200 OK</D:status>
</D:propstat>
</D:response>`;

const multistatus = (...responses: string[]) =>
    `<?xml version="1.0" encoding="utf-8"?>\n<D:multistatus xmlns:D="DAV:">${responses.join("")}\n</D:multistatus>`;

const summarize = (xml: string) =>
    parseWebDavXmlToJson(xml).map(({ href, iscollection, resourcetype }) => ({ href, iscollection, resourcetype }));

describe("parseWebDavXmlToJson", () => {
    test("recognizes collections by the standard resourcetype alone", () => {
        expect(summarize(GO_WEBDAV)).toEqual([
            { href: "/public", iscollection: true, resourcetype: "collection" },
            { href: "/public/datasets", iscollection: true, resourcetype: "collection" },
            { href: "/public/hello.txt", iscollection: false, resourcetype: "" },
        ]);
        expect(parseWebDavXmlToJson(GO_WEBDAV)[2].getcontentlength).toBe(41);
    });

    test("parses an XRootD listing", () => {
        const xml = multistatus(
            xrootdResponse("/public/", 128, "<lp1:resourcetype><D:collection/></lp1:resourcetype>", 1),
            xrootdResponse("/public/datasets", 96, "<lp1:resourcetype><D:collection/></lp1:resourcetype>", 1),
            xrootdResponse("/public/hello.txt", 41, "<lp1:resourcetype/>", 0)
        );
        expect(summarize(xml)).toEqual([
            { href: "/public", iscollection: true, resourcetype: "collection" },
            { href: "/public/datasets", iscollection: true, resourcetype: "collection" },
            { href: "/public/hello.txt", iscollection: false, resourcetype: "" },
        ]);
    });

    test("recognizes collections by the iscollection property alone", () => {
        const xml = multistatus(xrootdResponse("/public/datasets", 96, "", 1));
        expect(parseWebDavXmlToJson(xml)[0].iscollection).toBe(true);
    });

    test("does not mistake a file named after a collection for one", () => {
        const xml = multistatus(xrootdResponse("/public/collection.txt", 5, "<lp1:resourcetype/>", 0));
        expect(parseWebDavXmlToJson(xml)[0].iscollection).toBe(false);
    });

    test("keeps the root collection's href", () => {
        const xml = multistatus(xrootdResponse("/", 0, "<lp1:resourcetype><D:collection/></lp1:resourcetype>", 1));
        expect(parseWebDavXmlToJson(xml)[0].href).toBe("/");
    });
});
