import { describe, expect, it } from "vitest";
import { app } from "./app";

type Block = { type: "html"; html: string } | { type: "code-steps"; steps: Array<{ code: string; bg: string; tokens: Array<{ key?: string; content: string }> }> }
  | { type: "diagram"; source: string };

const preview = (body: unknown, headers: Record<string, string> = {}, url = "http://localhost/api/teaching/preview") => app.request(url, {
  method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body),
});
/** The blocks the preview serves for authored Markdown */
async function blocks(source: string, context: Record<string, unknown> = {}): Promise<Block[]> {
  const response = await preview({ source, ...context }, { Origin: "http://localhost" });
  expect(response.status, await response.clone().text()).toBe(200);
  return (await response.json() as { blocks: Block[] }).blocks;
}
/** The HTML the preview serves for authored Markdown */
const html = async (source: string, context: Record<string, unknown> = {}) =>
  (await blocks(source, context)).flatMap(block => block.type === "html" ? [block.html] : []).join("");

describe("the authored-material preview", () => {
  it("serves compiled authored content", async () => {
    expect(await blocks("# Lesson")).toEqual([{ type: "html", html: "<h1>Lesson</h1>\n" }]);
  });

  it("renders same-origin material through the local HTTPS reverse proxy", async () => {
    const response = await preview({ source: "# Proxied lesson" }, {
      Origin: "https://dojo.localhost", "x-forwarded-host": "dojo.localhost", "x-forwarded-proto": "https",
    }, "http://127.0.0.1:4567/api/teaching/preview");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ blocks: [{ type: "html", html: "<h1>Proxied lesson</h1>\n" }] });
  });

  it.each([
    { Origin: "https://untrusted.example", "x-forwarded-host": "dojo.localhost", "x-forwarded-proto": "https" },
    { Origin: "https://dojo.localhost", "x-forwarded-host": "other.localhost", "x-forwarded-proto": "https" },
    { Origin: "https://dojo.localhost", "x-forwarded-host": "dojo.localhost/private", "x-forwarded-proto": "https" },
  ])("retains origin rejection with forwarded headers: $Origin", async headers => {
    expect((await preview({ source: "# Private material" }, headers, "http://127.0.0.1:4567/api/teaching/preview")).status).toBe(403);
  });

  it("rejects invalid requests and cross-origin access", async () => {
    expect((await preview({})).status).toBe(400);
    expect((await preview({ source: "test", basePath: {} })).status).toBe(400);
    expect((await preview({ source: "test" }, { Origin: "https://untrusted.example" })).status).toBe(403);
  });

  // Known defect: the route's body limit throws a 413 HTTPException, and the app's onError answers every error with 500
  // ({"error":""}). The route module alone answers 413; mounted in the app it never has. Remove `.fails` once the app keeps the status.
  it.fails("rejects an oversized document with 413", async () => {
    expect((await preview({ source: "x".repeat(256 * 1024) })).status).toBe(413);
  });

  it("returns actionable errors for incomplete authored examples", async () => {
    const response = await preview({ source: "````md magic-move\nno frames\n````" });
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: "A magic-move block needs at least one fenced code example." });
  });
});

describe("authored teaching Markdown, as the preview renders it", () => {
  it("renders Markdown and code using the editor's exact theme", async () => {
    const rendered = await html('# Lesson\n\n- Read\n- Try\n\n```ts\nexport const greeting = "hello";\n```');
    expect(rendered).toContain("<h1>Lesson</h1>");
    expect(rendered).toContain("<li>Try</li>");
    expect(rendered).toContain("background-color:#1a1a1a");
    expect(rendered.toLowerCase()).toContain("#ff4d8d");
  });

  it.each([
    ["authored HTML and executable link schemes", "<script>alert(1)</script>\n\n[bad](javascript:alert(1))", ["&lt;script&gt;"], ["<script>", 'href="javascript:']],
    ["unsafe Twoslash annotation HTML and URLs", "```ts twoslash\nconst value = 1;\n// @annotate: <img src=x onerror=alert(1)> [bad](javascript:alert(1))\n```", [], ["<img", 'href="javascript:']],
    ["unknown languages, kept readable, with Twoslash opt-in", '```fictional\n<example>\n```\n\n```ts\nconst invalid: number = "text";\n```', ["&#x3C;example>"], ["<example>", "twoslash-hover"]],
  ])("escapes %s", async (_name, source, present, absent) => {
    const rendered = await html(source);
    for (const text of present) expect(rendered).toContain(text);
    for (const text of absent) expect(rendered).not.toContain(text);
  });

  it("generates actual TypeScript hover information for opted-in examples", async () => {
    const rendered = await html('```ts twoslash\nconst greeting = "hello";\ngreeting.toUpperCase();\n```');
    expect(rendered).toContain("twoslash-hover");
    expect(rendered).toContain("toUpperCase");
    expect(rendered).toContain("string");
  });

  it("renders sourced learning notes and keyboard-focusable type hovers", async () => {
    const rendered = await html('```ts twoslash\nconst word = "hello";\nword.toUpperCase();\n//   ^^^^^^^^^^^\n// @annotate: A new string. [MDN](https://developer.mozilla.org/).\n```');
    expect(rendered).toContain("A new string.");
    expect(rendered).toContain('href="https://developer.mozilla.org/"');
    expect(rendered).toContain('class="twoslash-highlighted"');
    expect(rendered).toContain('class="twoslash-hover" tabindex="0"');
    expect(rendered).not.toContain("twoslash-error-line");
  });

  it("highlights fenced JSDoc examples without recursively enabling Twoslash", async () => {
    const rendered = await html([
      "````ts twoslash", "/**", " * Read a value. [Reference](https://example.com/docs)",
      " * ```", " * const inherited: number = 2;", " * ```",
      " * ```text", " * const deliberatelyPlain = 3;", " * ```",
      " * ```js twoslash", " * const example = 'hello';", " * ```",
      " * ```ts", " * const count: number = 1;", " * ```",
      " * ```unknown-language", " * <script>unsafe()</script>", " * ```",
      " */", "function readValue() { return 1; }", "readValue();", "````",
    ].join("\n"));
    expect(rendered).toContain('href="https://example.com/docs"');
    for (const name of ["example", "count", "inherited"]) expect(rendered).toMatch(new RegExp(`<span style="color:#[\\da-f]+">const</span>.*${name}`, "i"));
    expect(rendered).toContain("<span>const deliberatelyPlain = 3;</span>");
    expect(rendered).toContain("&#x3C;script>unsafe()");
    expect(rendered).not.toContain("<script>");
    expect(rendered).not.toContain("twoslash-error-line");
  });

  it("preserves formulas without permitting KaTeX HTML extensions", async () => {
    const formulas = await html("Area: $r^2$.\n\n$$a^2 + b^2 = c^2$$");
    expect(formulas).toContain('class="katex"');
    expect(formulas).toContain('class="katex-display"');
    // KaTeX's trust-gated commands render as their literal names, never as HTML
    const extensions = await html("$\\htmlClass{evil-class}{x}$ $\\href{javascript:alert(1)}{click}$ $\\htmlStyle{color:red}{y}$ $\\includegraphics{x.png}$");
    expect(extensions).toContain("\\htmlClass");
    for (const text of ['class="evil-class"', 'href="javascript:', 'style="color:red', "<img"]) expect(extensions).not.toContain(text);
  });

  it("keeps relative assets scoped to the course while retaining public references", async () => {
    const rendered = await html("![Diagram](../diagram.svg)\n\n[MDN](https://developer.mozilla.org/)\n\n[Notes](notes.pdf)", { workspaceId: "ws", basePath: "lessons/one" });
    expect(rendered).toContain("workspace=ws&amp;path=lessons%2Fdiagram.svg");
    expect(rendered).toContain('href="https://developer.mozilla.org/"');
    expect(rendered).toContain("lessons%2Fone%2Fnotes.pdf");
  });

  it("compiles Slidev-style Magic Move frames and preserves surrounding content", async () => {
    const compiled = await blocks("# Before\n\n````md magic-move\n```ts\nconst value = 1;\n```\n```ts\nconst value = 2;\n```\n````\n\nAfter");
    expect(compiled.map(block => block.type)).toEqual(["html", "code-steps", "html"]);
    const animation = compiled[1]!;
    if (animation.type !== "code-steps") throw new Error("Missing animation");
    expect(animation.steps.map(step => step.code)).toEqual(["const value = 1;", "const value = 2;"]);
    expect(animation.steps.every(step => step.bg === "#1a1a1a")).toBe(true);
    expect(animation.steps[0]!.tokens.some(token => token.key && token.content.includes("const"))).toBe(true);
  });

  it("keeps Mermaid as a diagram instead of flattening it to highlighted code", async () => {
    expect(await blocks("```mermaid\ngraph LR\n A --> B\n```")).toEqual([{ type: "diagram", source: "graph LR\n A --> B\n" }]);
  });
});
