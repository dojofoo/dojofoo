import { expect, it } from "vitest";
import { editorSchemes } from "./code-editor-theme";
import { renderMarkdown } from "./markdown";

// The Shiki adapter's narrow integration test: Markdown rendered with the real highlighter and editor themes.
const theme = editorSchemes[0].theme.name;

it.each([
  ["json", "[3, 8]"],
  ["markdown", "# Heading\n\n**important**"],
  ["jsx", "const View = () => <button>Try it</button>;"],
  ["tsx", "const View = () => <button>Try it</button>;"],
])("highlights %s code fences with the chosen editor scheme", async (language, code) => {
  const html = await renderMarkdown(`\`\`\`${language}\n${code}\n\`\`\``, theme);
  expect(html).toMatch(/<span style="color:/);
});

it("renders test output's Markdown, escaping raw HTML and rejecting unsafe links", async () => {
  const html = await renderMarkdown('**Expected**\n\n<img src=x onerror="alert(1)">\n\n[unsafe](javascript:alert(1))', theme);
  expect(html).toContain("<strong>Expected</strong>");
  expect(html).not.toContain("<img");
  expect(html).not.toContain('href="javascript:');
  expect(html).toContain("&lt;img");
});
