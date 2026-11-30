import { afterEach, expect, it, vi } from "vitest";
import type * as Monaco from "modern-monaco/editor-core";
import type { TypeScriptHover } from "./editor-language-contract";
import { attachDocumentation } from "./monaco-documentation";

// The documentation adapter's narrow integration test: a stand-in Monaco and documentation endpoint (fetch).
afterEach(() => { vi.unstubAllGlobals(); });

const code = "export function greet(name: string) { return name; }";

function fixture(answer: Omit<TypeScriptHover, "from" | "to">, language = "typescript") {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => ({ ok: true, json: async () => ({ from: 16, to: 21, ...answer }) }));
  vi.stubGlobal("fetch", fetch);
  let provider!: Monaco.languages.HoverProvider;
  const unregister = vi.fn();
  const model = {
    getValue: () => code, getVersionId: () => 1, getLanguageId: () => language,
    getPositionAt: (offset: number) => ({ lineNumber: 1, column: offset + 1 }),
    getOffsetAt: ({ column }: { column: number }) => column - 1,
  } as unknown as Monaco.editor.ITextModel;
  const monaco = {
    languages: {
      registerHoverProvider: (_: string, value: typeof provider) => { provider = value; return { dispose: unregister }; },
      getLanguages: () => [{ id: "typescript", aliases: ["ts"] }, { id: "javascript" }, { id: "python" }],
    },
    editor: { createModel: () => ({ dispose: () => {} }) },
    Range: class { constructor(public startLineNumber: number, public startColumn: number, public endLineNumber: number, public endColumn: number) {} },
  } as unknown as typeof Monaco;
  const token = { isCancellationRequested: false, onCancellationRequested: () => ({ dispose: () => {} }) } as unknown as Monaco.CancellationToken;
  const detach = attachDocumentation(monaco, model, "kata.ts", "/lesson/hover");
  const hover = async () => (await provider.provideHover(model, { lineNumber: 1, column: 18 } as Monaco.Position, token))!;
  return { fetch, unregister, detach, hover };
}

it("asks the endpoint about the hovered symbol and shows its answer as untrusted Markdown, references last", async () => {
  const f = fixture({ signature: "function greet(name: string): string", documentation: "Say **hello**.", tags: [
    { name: "see", text: "https://example.com/reference" },
    { name: "param", text: "name - Learner name." },
    { name: "example", text: 'greet("Ada")' },
  ] });
  const result = await f.hover();
  expect(f.fetch).toHaveBeenCalledOnce();
  expect(f.fetch.mock.calls[0][0]).toBe("/lesson/hover");
  expect(JSON.parse(String(f.fetch.mock.calls[0][1].body))).toEqual({ code, filePath: "kata.ts", position: 17 });
  expect(result.range).toMatchObject({ startLineNumber: 1, startColumn: 17, endLineNumber: 1, endColumn: 22 });
  const parts = result.contents as Monaco.IMarkdownString[];
  expect(parts[0].value).toBe("```typescript\nfunction greet(name: string): string\n```");
  expect(parts[1].value).toContain('```typescript\ngreet("Ada")\n```');
  expect(parts[2].value).toBe("**@param** `name` Learner name.");
  expect(parts.at(-1)?.value).toContain("[https://example.com/reference](<https://example.com/reference>)");
  expect(parts.every(part => !part.isTrusted && !part.supportHtml)).toBe(true);
  f.detach();
  expect(f.unregister).toHaveBeenCalledOnce();
});

it.each(["javascript", "typescript"])("gives unlabelled documentation fences the %s file's language and leaves labelled ones", async language => {
  const f = fixture({ signature: "function demo(): void", documentation: "```\nconst value = 1;\n```\n\n```text\nplain\n```\n\n```python\nprint(1)\n```", tags: [
    { name: "example", text: "~~~\ndemo();\n~~~" },
  ] }, language);
  const documentation = (await f.hover()).contents[1].value;
  expect(documentation).toContain(`\`\`\`${language}\nconst value`);
  expect(documentation).toContain(`~~~${language}\ndemo();\n~~~`);
  expect(documentation).toContain("```text\nplain\n```");
  expect(documentation).toContain("```python\nprint(1)\n```");
  f.detach();
});
