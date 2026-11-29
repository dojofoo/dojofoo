import { expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { validateManifest } from "@dojofoo/config";
import instructions, { kyoshiInstructions } from "./instructions";
import { parse } from "yaml";

const skillsRoot = new URL("../../skills/", import.meta.url);
const skills = readdirSync(skillsRoot);
const content = String(instructions.content);

// Wording is judged by live evals. These tests pin composition and the
// machine-read example, not individual sentences.
it("composes every shipped skill file into Kyoshi's instructions, templates verbatim under their name", () => {
  expect(content).toBe(`${kyoshiInstructions()}\n`);
  for (const skill of skills) {
    for (const file of readdirSync(new URL(`${skill}/`, skillsRoot))) {
      const source = readFileSync(new URL(`${skill}/${file}`, skillsRoot), "utf8").trim();
      expect(content, `${skill}/${file}`).toContain(file.endsWith(".tmpl")
        ? `### ${file}\n\n\`\`\`md\n${source}\n\`\`\``
        : source.replace(/^---\n[\s\S]*?\n---\n+/u, ""));
    }
  }
});

it("gives every skill Agent Skills frontmatter matching its folder, kept out of the instructions", () => {
  for (const skill of skills) {
    const source = readFileSync(new URL(`${skill}/SKILL.md`, skillsRoot), "utf8");
    const frontmatter = parse(source.match(/^---\n([\s\S]*?)\n---/u)?.[1] ?? "");
    expect(frontmatter).toMatchObject({ name: skill, description: expect.stringMatching(/\bUse (?:when|after)\b/u) });
    expect(content).not.toContain(`name: ${skill}\n`);
  }
});

it("names each skill in Kyoshi's instructions", () => {
  for (const skill of skills) expect(content).toContain(`**${skill}:**`);
});

it("ships a kata manifest example the CLI's manifest validator accepts", () => {
  const sample = String(instructions.content).match(/```yaml\n(test: [\s\S]*?)```/u)?.[1];
  const manifest = parse(sample!);
  expect(manifest.test).toBe("npx vitest run {template}");
  expect(manifest.katas[0]).toMatchObject({ name: expect.any(String), template: expect.stringMatching(/kata\.ts$/u) });
  expect(manifest.katas[0].test).toBeUndefined();
  // The example shows only the kata fields; a course adds its own name, version and description
  expect(validateManifest({ name: "Course", version: "1.0.0", description: "A course.", ...manifest })).toEqual([]);
});
