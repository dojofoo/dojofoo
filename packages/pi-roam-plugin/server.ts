import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { Http, workspaceServer } from "@earendil-works/pi-roam/v1/server";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { Appearance, Avatar, Folder } from "./contract.ts";
import { Library } from "./own.ts";
import { dojoPlugin } from "./plugin.ts";
import { localDojo } from "./server/local.ts";
import { serveStore } from "./server/store.ts";
import { serveLibrary } from "./server/library.ts";
import { serveMaterial } from "./server/material.ts";

export default defineFacet((host, facet) => {
  facet.contribute(Preferences, [Avatar, Appearance]);
  const dojo = localDojo();
  workspaceServer(host, Folder, { making: async () => ({ private: true }) });
  serveStore(host);
  serveLibrary(host, dojo);
  serveMaterial(host, dojo);

  const { origin } = dojo;
  contribute(host, dojoPlugin.id("frames"), self => {
    self.contribute(Http, { csp: { "frame-src": [origin], "img-src": [origin], "media-src": [origin + "/api/interactive/asset"] }, routes: {
      [`GET ${dojoPlugin.route("figure")}/:query`]: {
        async handler(request, ctx) {
          const library = await ctx.get(Library, {});
          const image = await library.request({ method: "GET", path: "/api/interactive/asset?" + request.params.query, body: "" }, ctx);
          if (image.status !== 200 || !image.type.startsWith("image/svg+xml")) return { kind: "error", status: 404 };
          const data = new TextEncoder().encode(image.body);
          return { kind: "bytes", mime: "image/svg+xml", inline: true, size: data.length,
            headers: { "content-security-policy": "sandbox; default-src 'none'" },
            read: async (start, length) => data.subarray(start, start + length) };
        },
      },
    } });
  });
});
