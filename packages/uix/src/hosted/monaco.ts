/** Monaco serializes numeric line layout into HTML. A host can forbid style attributes. */
export function layoutMonacoLine(line: HTMLElement) {
  for (const node of [line, ...line.querySelectorAll<HTMLElement>("[data-monaco-layout]")]) {
    const layout = node.getAttribute("data-monaco-layout");
    if (!layout) continue;
    for (const field of layout.split(";")) {
      const [name = "", value = ""] = field.split(":");
      if (/^(top|left|right|bottom|width|height|line-height|padding-right)$/.test(name) && /^-?[0-9.]+(px|%)?$/.test(value))
        node.style.setProperty(name, value);
    }
    node.removeAttribute("data-monaco-layout");
  }
}

/** Monaco changes its theme, ghost text and completion styles at runtime. */
export function monacoSheet() {
  const sheet = new CSSStyleSheet();
  document.adoptedStyleSheets.push(sheet);
  return {
    set textContent(value: string) { sheet.replaceSync("@scope ([data-dojo-root]) {" + value + "}"); },
    remove() { document.adoptedStyleSheets = document.adoptedStyleSheets.filter(s => s !== sheet); }
  };
}
