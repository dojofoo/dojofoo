import { kyoshiInstructions } from "../../packages/agents/src/eve/instructions.ts";
import { readFileSync } from "node:fs";
import { editorCore as editor } from "../../packages/uix/monaco-assets.ts";
import tailwind from "@tailwindcss/vite";
import { defineConfig } from "vite";

// Roam builds facets inside the plugin folder. Only bundle Dojo's UI, using Roam's React.
const styles = new Map();


export default defineConfig({
  base: "/",
  resolve: { dedupe: ["@base-ui/react"], alias: { "@": new URL("../../packages/ui/src", import.meta.url).pathname } },
  plugins: [tailwind(), {
    name: "dojo-roam-icons",
    enforce: "post",
    generateBundle(_, bundle) {
      const shared = [...styles.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, css]) => css).join("\n");
      bundle["uix.css"].source += "\n@scope ([data-dojo-tools]) {\n" + shared + "\n}";
      let icon = 0;
      for (const asset of Object.values(bundle)) {
        if (asset.type !== "asset" || !asset.fileName.endsWith(".css")) continue;
        asset.source = String(asset.source).replaceAll("url(/", "url(./").replace(/url\("data:image\/svg\+xml,([^"]+)"\)/g, (_, data) => {
          const fileName = "icon-" + (++icon) + ".svg";
          this.emitFile({ type: "asset", fileName, source: decodeURIComponent(data) });
          return `url("./${fileName}")`;
        });
      }
    },
  }, {
    name: "dojo-workspace",
    enforce: "pre",
    // Roam accepts bundled modules and local assets, not an import map or a CDN.
    transform(source, id) {
      // Theme attributes belong to this plugin's root, never Roam's document.
      if (id.endsWith("/lib/ui-preferences.ts")) return source.replace(/^ *apply\(\);/gm, "");
      // Keep Zod's jitless branch local to this bundle. The global config belongs to Roam.
      if (id.endsWith("/zod/v4/core/util.js")) return source.replace("if (globalConfig.jitless)", "if (true)");
      if (id.endsWith("/lib/monaco-runtime.ts"))
        return source.replace(/import editorCoreUrl .*;/, "").replace(/let map = document[\s\S]*?if \(!existing\) document.head.append\(map\);/, "");
      if (id.endsWith("/modern-monaco/dist/core.mjs"))
        // Only use the grammars registered by UIX. Roam does not serve the standalone CDN paths.
        return source.replace("await highlighter.loadGrammarFromCDN(...reqiredGrammars);", "if (!loadedGrammars.has(id)) return;")
          .replace(/let cdnUrl =[\s\S]*?const allLspProviders =/, `
          const monaco = await import(${JSON.stringify(editor)});
          const builtinLSPProviders = {};
          const allLspProviders =`).replace(/if \(!document.getElementById\("monaco-editor-core-css"\)\) \{[\s\S]*?\n  \}/, "");
      if (id === editor) {
        const css = JSON.parse(source.match(/export const cssBundle = (.*)/)[1]);
        let asset = 0;
        styles.set("monaco", css.replace(/url\(data:(font\/ttf|image\/png|image\/svg\+xml);base64,([^)]+)\)/g, (_, mime, data) => {
          const fileName = "monaco-" + (++asset) + "." + mime.split("/")[1].split("+")[0];
          this.emitFile({ type: "asset", fileName, source: Buffer.from(data, "base64") });
          return `url(./${fileName})`;
        }));
        const output = source.replace(/export const cssBundle = .*/, "")
          // Roam serves .mjs assets as binary. Use Monaco's own local worker for small lesson files.
          .replace(/function createEditorWorkerMain\(\) \{[\s\S]*?\n\}/, "function createEditorWorkerMain() {}")
          .replace("this._worker = this._register(createWebWorker(this._workerDescriptorOrWorker));", "return this._worker = this._createFallbackLocalWorker();")
          // Monaco serializes line layout into HTML, which Roam's style-src-attr blocks.
          // Keep the numeric layout on each line and apply it through the DOM instead.
          .replace(/if \(_ViewLayerRenderer\._ttPolicy\) \{\s*(\w+HTML) =/g,
            '$1 = $1.replaceAll(\' style="\', \' data-monaco-layout="\'); $&')
          .replace(/line\.setDomNode\((currChild|source)\);/g, "layoutMonacoLine($1); $&")
          .replace("function createStyleSheet(container", `
            function layoutMonacoLine(line) {
              for (const node of [line, ...line.querySelectorAll("[data-monaco-layout]")]) {
                const layout = node.getAttribute("data-monaco-layout");
                if (!layout) continue;
                for (const field of layout.split(";")) {
                  const [name, value] = field.split(":");
                  if (/^(top|left|right|bottom|width|height|line-height|padding-right)$/.test(name) && /^-?[0-9.]+(px|%)?$/.test(value))
                    node.style.setProperty(name, value);
                }
                node.removeAttribute("data-monaco-layout");
              }
            }
            function monacoSheet() {
              const sheet = new CSSStyleSheet();
              document.adoptedStyleSheets.push(sheet);
              return {
                set textContent(value) { sheet.replaceSync("@scope ([data-dojo-tools]) {" + value + "}"); },
                remove() { document.adoptedStyleSheets = document.adoptedStyleSheets.filter(s => s !== sheet); }
              };
            }
            function createStyleSheet(container`)
          // The theme, ghost text and completion list use dynamic styles.
          .replace(/this\._globalStyleElement = createStyleSheet\(void 0, \(style\) => \{\s*style.className = "monaco-colors";[\s\S]*?\}\);/,
            "this._globalStyleElement = monacoSheet(); this._globalStyleElement.textContent = this._allCSS;")
          .replace("this._styleSheet = createStyleSheet(mainWindow.document.head, (s) => s.textContent = cssStyle);",
            "this._styleSheet = monacoSheet(); this._styleSheet.textContent = cssStyle;")
          .replace("const styleElement = createStyleSheet(this.view.domNode);",
            "const styleElement = monacoSheet(); this.disposables.add(toDisposable(() => styleElement.remove()));");
        if (!output.includes("layoutMonacoLine(currChild)") || !output.includes("layoutMonacoLine(source)") ||
            !output.includes("newLinesHTML = newLinesHTML.replaceAll") || !output.includes("invalidLinesHTML = invalidLinesHTML.replaceAll") ||
            !output.includes("this._globalStyleElement = monacoSheet()"))
          this.error("Monaco rendering changed. Review the Roam layout and theme integration.");
        return output;
      }
      // Older UIX components still ship static style tags. Move their existing
      // declarations into the external stylesheet accepted by the host CSP.
      if (id.includes("/packages/uix/src/") && source.includes("<style href=")) {
        const original = source;
        for (const [, name, css] of original.matchAll(/const (\w+) = (?:\/\* css \*\/ )?`([^`]+)`/g)) {
          if (css.includes("${")) continue;
          const tag = new RegExp('<style href="([^"]+)" precedence="default">\\s*{' + name + '}\\s*</style>', "g");
          source = source.replace(tag, (_, key) => { styles.set(key, css); return "<></>"; });
        }
        if (source !== original) return source;
      }
      // This is a single JS module. Roam loads assets, so Vite has no chunks to preload.
      if (id === "\0vite/preload-helper.js") return "export const __vitePreload = load => load()";
      if (id.endsWith("/routes/$.ts"))
        return 'import { createFileRoute } from "@tanstack/react-router"; export const Route = createFileRoute("/$")({});';
      if (id.endsWith("/components/app-shell.tsx"))
        return source.replace('(await import("./settings-billing")).SettingsContent', "null");
      if (id.endsWith("/lib/lazy-motion.ts"))
        return 'import { domAnimation } from "motion/react"; export const loadMotionFeatures = async () => domAnimation;';
    },
    buildStart() {
      styles.clear();
      const kyoshi = kyoshiInstructions("In Pi Roam use only dojo_draft to list or read the selected draft’s saved files and dojo_propose for edits. Show one exact replacement at a time. The author reviews and saves changes in the editor. No shell, external files, evaluations or automatic writes are available. Never claim a proposed change is saved.");
      this.emitFile({ type: "asset", fileName: "kyoshi.ts", source: "export default " + JSON.stringify(kyoshi) + ";\n" });
      const fileName = "dojofoo-mono.svg";
      const source = readFileSync("../../assets/brand/" + fileName, "utf8");
      this.emitFile({ type: "asset", fileName: "dojofoo-black.svg", source: source.replaceAll("fill:white", "fill:black") });
    },
  }],
  css: { postcss: { plugins: [{
    postcssPlugin: "dojo-scope",
    // Cross-document navigation belongs to Roam. Only use Dojo’s in-app transitions.
    AtRule: { "view-transition": rule => rule.remove() },
    Rule(rule) {
      // Elanor owns visibility of the copy, success and error glyphs in chat.
      if (rule.selector === ":where(.ui-as) svg") rule.selector += ":not(:where([data-roam-chat] *))";
      if (rule.selector.startsWith(":is(.dark,") && !rule.selector.includes("data-base-ui-portal"))
        rule.selector += ", :scope:is(body:has([data-dojo-app=dark]) [data-base-ui-portal])";
      // Pi portals the settings and pickers outside the themed Dojo tree.
      const theme = rule.selector.match(/^(?::root)?(\[data-ui-(?:theme|derive)[^\]]*\])(:is\(\.dark|,)/);
      if (theme && !rule.selector.includes("data-base-ui-portal")) {
        const mode = theme[2] === "," ? "light" : "dark";
        rule.selector += `, :scope:is(body:has([data-dojo-app=${mode}] ${theme[1]}) [data-base-ui-portal])`;
      }
      if (!rule.source?.input.file?.endsWith("view-transitions.css"))
        rule.selector = rule.selector.replaceAll(":root", ":scope");
    },
  }] } },
  build: {
    modulePreload: false,
    assetsInlineLimit: 0,
    rolldownOptions: {
      input: { uix: "entry.ts" },
      preserveEntrySignatures: "strict",
      external: [/^react(-dom)?($|\/)/],
      output: { codeSplitting: false, entryFileNames: "uix.js", assetFileNames: "[name][extname]" },
    },
  },
});
