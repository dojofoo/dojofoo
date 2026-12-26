import { fileURLToPath } from "node:url";
import { editorCore as editor } from "./monaco-assets.ts";

const layout = fileURLToPath(new URL("./src/hosted/monaco.ts", import.meta.url));

// For an embedded UI with strict CSP: external styles, locally served assets and no inline scripts.
export function hostedAssets() {
  const styles = new Map();
  return [{
    name: "dojo-hosted-styles",
    enforce: "post",
    generateBundle(_, bundle) {
      const shared = [...styles.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, css]) => css).join("\n");
      bundle["uix.css"].source += "\n@scope ([data-dojo-root]) {\n" + shared + "\n}";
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
    name: "dojo-hosted-assets",
    enforce: "pre",
    buildStart() { styles.clear(); },
    resolveId(id) { if (id === "virtual:dojo-monaco-url") return "\0dojo-monaco-url"; },
    load(id) { if (id === "\0dojo-monaco-url") return 'export default ""'; },
    // Local editor and grammars for hosts without an import map, CDN or worker URL.
    transform(source, id) {
      // A single module has no chunks to preload. Vite's fallback needs a document module URL.
      if (id === "\0vite/preload-helper.js") return "export const __vitePreload = load => load()";
      // Keep Zod's jitless branch local to this bundle. The global config belongs to the host.
      if (id.endsWith("/zod/v4/core/util.js")) return source.replace("if (globalConfig.jitless)", "if (true)");
      if (id.endsWith("/modern-monaco/dist/core.mjs")) {
        // Only use the grammars registered by UIX. The host does not serve the standalone CDN paths.
        const output = source.replace("await highlighter.loadGrammarFromCDN(...reqiredGrammars);", "if (!loadedGrammars.has(id)) return;")
          .replace(/let cdnUrl =[\s\S]*?const allLspProviders =/, `
          const monaco = await import(${JSON.stringify(editor)});
          const builtinLSPProviders = {};
          const allLspProviders =`).replace(/if \(!document.getElementById\("monaco-editor-core-css"\)\) \{[\s\S]*?\n  \}/, "")
          .replace('Reflect.set(globalThis, "MonacoEnvironment",', 'Object.assign(monaco.MonacoEnvironment,');
        if (!output.includes("Object.assign(monaco.MonacoEnvironment,") || output.includes("editorCoreModuleUrl"))
          this.error("Review modern-monaco's loader before embedding this version.");
        return output;
      }
      if (id === editor) {
        const css = JSON.parse(source.match(/export const cssBundle = (.*)/)[1]);
        let asset = 0;
        styles.set("monaco", css.replace(/url\(data:(font\/ttf|image\/png|image\/svg\+xml);base64,([^)]+)\)/g, (_, mime, data) => {
          const fileName = "monaco-" + (++asset) + "." + mime.split("/")[1].split("+")[0];
          this.emitFile({ type: "asset", fileName, source: Buffer.from(data, "base64") });
          return `url(./${fileName})`;
        }));
        // The surrounding app may have its own Monaco or AMD loader. Keep both untouched.
        const output = 'import { layoutMonacoLine, monacoSheet } from ' + JSON.stringify(layout) + ';\n' +
          "export const MonacoEnvironment = {};\n" + source
          .replace(/export const cssBundle = .*/, "")
          .replace("return globalThis.MonacoEnvironment;", "return MonacoEnvironment;")
          .replace("var globalWithAMD = globalThis;", "var globalWithAMD = {};")
          // Use Monaco's own local worker for small lesson files.
          .replace(/function createEditorWorkerMain\(\) \{[\s\S]*?\n\}/, "function createEditorWorkerMain() {}")
          .replace("this._worker = this._register(createWebWorker(this._workerDescriptorOrWorker));", "return this._worker = this._createFallbackLocalWorker();")
          // Monaco serializes line layout into HTML, which a strict style-src-attr blocks.
          // Keep the numeric layout on each line and apply it through the DOM instead.
          .replace(/if \(_ViewLayerRenderer\._ttPolicy\) \{\s*(\w+HTML) =/g,
            '$1 = $1.replaceAll(\' style="\', \' data-monaco-layout="\'); $&')
          .replace(/line\.setDomNode\((currChild|source)\);/g, "layoutMonacoLine($1); $&")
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
          this.error("Monaco rendering changed. Review the embedded layout and theme integration.");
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
    },
  }];
}

// Dojo's document styles belong to the embedding root. View transitions still run on the document.
export const hostedScope = {
  postcssPlugin: "dojo-hosted-scope",
  AtRule: { "view-transition": rule => rule.remove() },
  Rule(rule) {
    if (!rule.source?.input.file?.endsWith("view-transitions.css"))
      rule.selector = rule.selector.replaceAll(":root", ":scope").replace(/^body$/, ":scope");
  },
  OnceExit(root, { postcss }) {
    // The host entry has explicit scopes for native surfaces. Side-effect CSS from
    // React components, CSS modules, KaTeX and Shiki also needs a boundary.
    const host = root.nodes.find(node => node.name === "scope" && node.params.startsWith("([data-dojo-root]"));
    const params = host?.params ?? "([data-dojo-root])";
    const wrap = nodes => {
      if (!nodes.length) return;
      const scope = postcss.atRule({ name: "scope", params });
      nodes[0].before(scope);
      for (const node of nodes) scope.append(node);
    };
    if (host) {
      // Tailwind hoists its custom property defaults outside the utilities layer.
      root.walkAtRules("layer", layer => {
        if (layer.params === "properties") wrap([layer]);
      });
      return;
    }
    wrap(root.nodes.filter(node => node.type === "rule" || ["media", "supports", "layer", "container", "starting-style"].includes(node.name)));
  },
};
