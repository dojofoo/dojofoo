import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { esmExternalRequirePlugin } from "vite";
import tailwind from "@tailwindcss/vite";
import { hostedGuidance, hostedKyoshi, hostedTools } from "@dojofoo/agents/hosted-build";
import { hostedAssets, hostedScope } from "@dojofoo/uix/hosted-assets";

const source = path => fileURLToPath(new URL("./src/" + path, import.meta.url));

// A single client module, linked against the host's React.
export function hostedCourses({ plugins = [], styles = [] } = {}) {
  return {
    base: "/",
    resolve: {
      dedupe: ["@base-ui/react"],
      alias: [
        { find: "@", replacement: source("").slice(0, -1) },
        { find: /^\.\/routes\/\$$/, replacement: source("hosted/fallback.ts") },
      ],
    },
    plugins: [tailwind(), hostedAssets(), {
      name: "dojo-course-client",
      buildStart() {
        this.emitFile({ type: "asset", fileName: "tools.ts", source:
          "export const tools = " + JSON.stringify(hostedTools) + " as const;\n" +
          "export const guidance = " + JSON.stringify(hostedGuidance) + " as const;\n" });
        this.emitFile({ type: "asset", fileName: "kyoshi.ts", source: "export default " + JSON.stringify(hostedKyoshi()) + ";\n" });
        this.emitFile({ type: "asset", fileName: "client.ts", source: readFileSync(source("hosted/client.ts"), "utf8") });
      },
    }, ...plugins],
    css: { postcss: { plugins: [...styles, hostedScope] } },
    build: {
      modulePreload: false,
      assetsInlineLimit: 0,
      rolldownOptions: {
        input: { uix: "entry.ts" },
        preserveEntrySignatures: "strict",
        plugins: [esmExternalRequirePlugin({ external: [/^react(-dom)?($|\/)/] })],
        output: { codeSplitting: false, entryFileNames: "uix.js", assetFileNames: "[name][extname]" },
      },
    },
  };
}
