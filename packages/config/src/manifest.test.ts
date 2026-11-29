import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig, parseManifest, validateManifest } from "./index";

describe("configuration", () => {
  it("loads the legacy generated config without requiring @dojofoo/config", () => {
    const root = mkdtempSync(join(tmpdir(), "dojofoo-config-"));
    try {
      writeFileSync(resolve(root, "dojo.config.ts"), [
        'import { defineConfig } from "@dojofoo/config"',
        "",
        "export default defineConfig()",
      ].join("\n"));

      expect(loadConfig(root).katasPath).toBe(resolve(root, "katas"));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("course discovery metadata", () => {
  it("parses a documented YAML manifest", () => {
    expect(parseManifest(`
# Inline author guidance remains outside the data model.
mode: interactive
name: "@acme/learning"
version: 1.0.0
description: Learn through authored MDX.
lessons: lessons/introduction.json
`, "/course/dojo.yaml")).toMatchObject({
      mode: "interactive",
      name: "@acme/learning",
      lessons: "lessons/introduction.json",
    });
  });

  it("accepts a minimal interactive course without kata fields", () => {
    expect(validateManifest({
      mode: "interactive",
      name: "@acme/learning",
      version: "1.0.0",
      description: "Learn through authored interactions.",
      lessons: "lessons/introduction.json",
    })).toEqual([]);
  });

  it("accepts language, framework, author, and topical tags", () => {
    expect(validateManifest({
      name: "@acme/effect",
      version: "1.0.0",
      description: "Learn Effect.",
      author: "Ada Lovelace",
      language: "TypeScript",
      framework: "Effect",
      tags: ["Functional programming"],
      test: "pnpm test {template}",
      katas: [{ template: "katas/001/solution.ts" }],
    })).toEqual([]);
  });

  it("rejects tags that repeat the language or framework facets", () => {
    expect(validateManifest({
      name: "@acme/effect",
      version: "1.0.0",
      description: "Learn Effect.",
      language: "TypeScript",
      framework: "Effect",
      tags: ["typescript", "EFFECT", "Functional programming"],
      test: "pnpm test {template}",
      katas: [{ template: "katas/001/solution.ts" }],
    })).toEqual([
      '"tags" must not repeat "language" or "framework"',
    ]);
  });
});
