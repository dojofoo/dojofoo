import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readPrompt } from "../prompts";
import { checkEvaluationRequest, senseiWordBudget } from "./preflight";

const roots: string[] = [];
afterEach(async () => { await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))); });

const validSensei = "# Lesson\n\n## Start\n\n- **Hook:** h\n- **Builds on:** b\n- **First move:** f\n\n## Teach\n\n## Stumbling points\n\n## Evidence\n\n## Review\n\n- **Boundary:** b\n- **Predict:** p\n";
const template = readPrompt("skills/kata-lessons/SENSEI.tmpl");
const filledTemplate = template.replace(/\{[^{}\n]*\}/gu, "x");

async function draft() {
  const root = await mkdtemp(join(tmpdir(), "dojo-eval-request-")); roots.push(root);
  await mkdir(join(root, "src"));
  await writeFile(join(root, "src", "INTRO.md"), "# Chapter\n\nWhat this chapter covers.\n");
  await writeFile(join(root, "dojo.yaml"), "katas:\n  - name: first\n    template: src/first/solution.ts\n  - name: second\n    template: src/second/solution.ts\n");
  await writeFile(join(root, "README.md"), "# Course\n\nWhat the learner builds.\n");
  for (const lesson of ["first", "second"]) {
    await mkdir(join(root, "src", lesson), { recursive: true });
    await writeFile(join(root, "src", lesson, "INTRO.md"), `# ${lesson}\n\nWhat this lesson covers.\n`);
    await writeFile(join(root, "src", lesson, "SENSEI.md"), validSensei);
    await writeFile(join(root, "src", lesson, "solution.ts"), "export const solution = () => {};");
    await writeFile(join(root, "src", lesson, "solution.test.ts"), 'it("works", () => {});');
  }
  return root;
}

/** Lesson "first" of a valid draft, with its SENSEI (`null` removes it, `mdx` replaces it with SENSEI.mdx) and checks changed. */
type Lesson = { sensei?: string | null; mdx?: string; tests?: string | null };
async function draftWith(lesson: Lesson) {
  const root = await draft();
  const folder = join(root, "src", "first");
  if (lesson.sensei === null || lesson.mdx !== undefined) await rm(join(folder, "SENSEI.md"));
  else if (lesson.sensei !== undefined) await writeFile(join(folder, "SENSEI.md"), lesson.sensei);
  if (lesson.mdx !== undefined) await writeFile(join(folder, "SENSEI.mdx"), lesson.mdx);
  if (lesson.tests === null) await rm(join(folder, "solution.test.ts"));
  else if (lesson.tests !== undefined) await writeFile(join(folder, "solution.test.ts"), lesson.tests);
  return root;
}

// The free lesson preflight runs before any paid attempt. It catches missing or unfinished material, never teaching quality or headings.
describe("the lesson preflight", () => {
  it.each<[string, Lesson]>([
    ["free-form notes with no prescribed sequence or headings", { sensei: "# Callback values\n\nA callback is a function passed to another function. The learner may confuse passing it with calling it. A returned value and a discarded expression differ.\n\nAn explanation of that distinction on a fresh example gives evidence beyond a passing test." }],
    ["a single paragraph without a title", { sensei: "A callback is a function passed to another function. Check whether the learner distinguishes passing a function from calling it before assuming this is understood." }],
    ["compact notes without scripted questions or a hint sequence", { sensei: "# Running totals\n\n## Start\n- **Hook:** A receipt grows as items are added.\n- **Builds on:** Variables, addition and loops.\n- **First move:** One item before a whole basket.\n\n## Teach\nAn update replaces the previous value. On a receipt, adding 3 to a total of 4 leaves 7. A different basket lets the learner apply this idea.\n\n## Stumbling points\nResetting inside the loop loses earlier items. Two differently priced items reveal this; contrast initialization with updating.\n\n## Evidence\nThe learner can explain where earlier items are remembered and predict another basket.\n\n## Review\n- **Boundary:** Empty baskets and the meaning of zero.\n- **Predict:** A basket with a returned item.\n" }],
    ["braces inside code", { sensei: `${filledTemplate}\n\`if (a) { b }\`` }],
    ["an MDX-only lesson with an expression", { mdx: `${filledTemplate}\n{props.some value}` }],
    ["a plain test", { tests: 'it("returns the largest", () => {})' }],
    ["a table-driven test", { tests: 'it.each([[1]])("keeps %i", () => {})' }],
  ])("accepts %s", async (_name, lesson) => {
    await expect(checkEvaluationRequest(await draftWith(lesson), ["first"])).resolves.toBeUndefined();
  });

  it.each<[string, Lesson, RegExp]>([
    ["empty guidance", { sensei: " \n " }, /Add lesson-specific teaching material to SENSEI\./u],
    ["the unfilled template", { sensei: template }, /placeholders/u],
    ["guidance beyond one screen", { sensei: `${filledTemplate}\n${"word ".repeat(senseiWordBudget)}` }, /budget/u],
    ["the new-lesson todos", { tests: 'it.todo("returns the largest")' }, /Turn the todo checks into real tests\./u],
    ["an empty test file", { tests: "" }, /Write the lesson's checks/u],
    ["missing checks and guidance", { sensei: null, tests: null }, /test\.ts[\s\S]*SENSEI\.md/u],
  ])("refuses %s before spending an attempt", async (_name, lesson, finding) => {
    const failure = await checkEvaluationRequest(await draftWith(lesson), ["first"]).catch(error => error);
    expect(failure).toMatchObject({ name: "MaterialFailure", message: expect.stringMatching(finding) });
    expect(failure.message).toContain("no attempt was used");
  });

  it("names unfinished placeholders without imposing teaching headings", async () => {
    const root = await draftWith({ sensei: "# Lesson\n\n## Start\n\n- **Hook:** {situation from the learner's world}\n" });
    const failure = await checkEvaluationRequest(root, ["first"]).catch(error => error);
    expect(failure.message).toContain("placeholders");
    expect(failure.message).not.toContain("## Teach");
  });
});

describe("checkEvaluationRequest", () => {
  it("refuses more than two lessons or a repeated one as an invalid request", async () => {
    const root = await draft();
    for (const lessonIds of [[], ["first", "first"], ["first", "second", "third"]]) {
      await expect(checkEvaluationRequest(root, lessonIds)).rejects.toMatchObject({ name: "EvaluationRefused", code: "invalid_request" });
    }
    await expect(checkEvaluationRequest(root, ["first", "second"])).resolves.toBeUndefined();
  });

  it("checks a chapter lesson against the scaffold and test actually used by the runner", async () => {
    const root = await draft();
    await writeFile(join(root, "dojo.yaml"), JSON.stringify({ chapters: [
      { id: "default", title: "First chapter", path: "src", lessons: [{ id: "first", template: "src/first/solution.ts" }] },
    ] }));
    await expect(checkEvaluationRequest(root, ["first"])).resolves.toBeUndefined();
    await rm(join(root, "src/first/solution.test.ts"));
    await writeFile(join(root, "src/first/other.test.ts"), 'it("unrelated", () => {});');
    await expect(checkEvaluationRequest(root, ["first"])).rejects.toThrow("src/first/solution.test.ts");
  });

  it("cannot expand the scope to unknown lessons", async () => {
    const root = await draft();
    await expect(checkEvaluationRequest(root, ["elsewhere"])).rejects.toMatchObject({ code: "invalid_request", message: expect.stringContaining("not in this course") });
  });

  it("identifies malformed authored YAML before spending an evaluation attempt", async () => {
    const root = await draft();
    await writeFile(join(root, "dojo.yaml"), "name: Arrays: largest\nkatas:\n  - name: first\n");
    await expect(checkEvaluationRequest(root, ["first"])).rejects.toMatchObject({
      name: "MaterialFailure", message: expect.stringContaining("Invalid authored dojo.yaml"),
    });
    await writeFile(join(root, "dojo.yaml"), 'name: "Arrays: largest"\nkatas:\n  - name: first\n    template: src/first/solution.ts\n');
    await expect(checkEvaluationRequest(root, ["first"])).resolves.toBeUndefined();
  });

  it.each(["null", "name: Draft", "katas: [null]", "katas: [{}]"])("rejects an invalid authored manifest shape: %s", async source => {
    const root = await draft();
    await writeFile(join(root, "dojo.yaml"), source);
    await expect(checkEvaluationRequest(root, ["first"])).rejects.toMatchObject({ name: "MaterialFailure" });
  });

  it("preserves a missing workspace file as infrastructure, not bad teaching material", async () => {
    const root = await draft();
    await rm(join(root, "dojo.yaml"));
    await expect(checkEvaluationRequest(root, ["first"])).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("rejects duplicate lesson IDs before spending an attempt", async () => {
    const root = await draft();
    await writeFile(join(root, "dojo.yaml"), "katas:\n  - name: first\n    template: src/first/solution.ts\n  - name: first\n    template: src/first/solution.ts\n");
    await expect(checkEvaluationRequest(root, ["first"])).rejects.toMatchObject({ name: "MaterialFailure", message: expect.stringContaining("Duplicate lesson ID: first") });
  });
});
