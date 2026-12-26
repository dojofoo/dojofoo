import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { add } from "../src/commands/add";
import { dojoDir, readCourseManifest } from "@dojofoo/config";
import { advanceInteractiveLesson, answerInteractiveQuestion, completeSlideChapter, getInteractiveLesson, selectInteractiveMaterial } from "../../ui/src/server/interactive/service";
import { compileTeachingDocument } from "../../ui/src/server/teaching-markdown";
import { sectionRun } from "../../ui/src/server/interactive/section-service";

const sources = resolve(import.meta.dirname, "../../../courses");
const temporary: string[] = [];
afterEach(() => { vi.unstubAllEnvs(); for (const directory of temporary.splice(0)) rmSync(directory, { recursive: true, force: true }); });

function digest(directory: string): string {
  const hash = createHash("sha256");
  const walk = (path: string) => {
    for (const entry of readdirSync(path, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      hash.update(entry.name);
      if (entry.isDirectory()) walk(resolve(path, entry.name));
      else hash.update(readFileSync(resolve(path, entry.name)));
    }
  };
  walk(directory);
  return hash.digest("hex");
}

it("installs the structured documentation starter with separate introductions and durable lesson completion", async () => {
  const source = resolve(sources, "how-to-use-dojofoo");
  const original = digest(source);
  const root = mkdtempSync(resolve(tmpdir(), "dojo-structured-starter-")); temporary.push(root);
  vi.stubEnv("DOJOFOO_HOME", resolve(root, "state"));
  await add(root, [source, "--master"]);
  const first = getInteractiveLesson(root, "how-to-use-dojofoo");
  expect(first).toMatchObject({ format: "mdx-course", complete: false, structure: { current: { kind: "course" } } });
  const run = sectionRun(root, "how-to-use-dojofoo")!;
  for (const chapter of run.course.children) {
    await run.select(chapter.id);
    expect(getInteractiveLesson(root, "how-to-use-dojofoo").structure?.current.kind).toBe("chapter");
    for (const lesson of chapter.children) {
      await run.activate(lesson.children.at(-1)!.id);
      await run.request("lesson.finish", "learner");
    }
  }
  expect(getInteractiveLesson(root, "how-to-use-dojofoo").complete).toBe(true);
  expect(sectionRun(root, "how-to-use-dojofoo")!.read().completed).toContain(run.course.id);
  expect(digest(source)).toBe(original);
});

for (const [id, title] of [
  ["create-your-own-dojo", "Create your own dojo"],
  ["how-to-run-a-dojo", "How to use dojofoo"],
] as const) it(`${title} installs as an independent editable draft and preserves interactive progress`, async () => {
  const source = resolve(sources, id);
  expect(existsSync(resolve(source, "dojo.yaml"))).toBe(true);
  const original = digest(source);
  const root = mkdtempSync(resolve(tmpdir(), "dojo-starter-content-"));
  temporary.push(root);
  vi.stubEnv("DOJOFOO_HOME", resolve(root, "state"));
  await add(root, [source, "--master"]);
  const installed = dojoDir(root, id!);
  expect(installed).not.toBe(source);
  expect(readCourseManifest(root, id!)).toMatchObject({ name: id, mode: "interactive", marketplace: false });
  expect(readFileSync(resolve(installed, "DOJO.md"), "utf8")).toContain("Draft");
  const first = getInteractiveLesson(root, id!);
  expect(first.title).toBe(title);
  expect(first.lessonTitle).toBe(first.lessons[0].title);
  expect(first.totalSteps).toBeGreaterThan(0);
  const stepIds = new Set<string>();
  let step = first;
  let questions = 0;
  while (!step.complete) {
    const current = step.current!;
    const slideKey = `${step.lessonId}/${current.id}`;
    expect(stepIds.has(slideKey)).toBe(false);
    stepIds.add(slideKey);
    if (current.type === "present") {
      expect(current.content.trim().length).toBeGreaterThan(80);
      const blocks = await compileTeachingDocument(current.content);
      expect(blocks.length).toBeGreaterThan(0);
      expect(blocks.every(block => block.type === "html")).toBe(true);
      for (const match of current.content.matchAll(/https:\/\/dojo\.foo\/(docs|authoring)([^\s)#]*)/gu)) {
        const path = `${match[1]}${match[2]}`;
        const page = resolve(sources, "../apps/web/content", path);
        expect(existsSync(`${page}.mdx`) || existsSync(resolve(page, "index.mdx")), path).toBe(true);
      }
    }
    else if (current.type === "question") {
      questions += 1;
      expect(current.prompt.trim().length).toBeGreaterThan(20);
      expect(() => advanceInteractiveLesson(root, id!)).toThrow("Answer the question correctly before continuing");
      expect(answerInteractiveQuestion(root, "deliberately incorrect", id!).response?.correct).toBe(false);
      expect(answerInteractiveQuestion(root, current.answers[0]!, id!).response?.correct).toBe(true);
    }
    if (step.format === "mdx-slides" && step.step === step.totalSteps - 1) {
      step = completeSlideChapter(root, step.lessonId, id!);
      if (!step.complete) {
        const next = step.lessons.find(item => item.state !== "done" && item.state !== "locked");
        expect(next).toBeDefined();
        step = selectInteractiveMaterial(root, { lessonId: next!.id }, id!);
      }
    } else step = advanceInteractiveLesson(root, id!);
    expect(getInteractiveLesson(root, id!).step).toBe(step.step);
  }
  if (first.format === "mdx-slides") expect(questions).toBe(0);
  else expect(questions).toBeGreaterThan(0);
  expect(stepIds.size).toBeGreaterThanOrEqual(6);
  const reopened = resolve(root, "../", `${root.split("/").at(-1)}-reopened`);
  temporary.push(reopened);
  cpSync(root, reopened, { recursive: true });
  expect(getInteractiveLesson(reopened, id!)).toMatchObject({ complete: true, lessonId: step.lessonId, step: step.step });
  writeFileSync(resolve(installed, "learner-notes.md"), "My own changes\n");
  await expect(add(root, [source, "--master"])).rejects.toThrow("already installed");
  expect(readFileSync(resolve(installed, "learner-notes.md"), "utf8")).toBe("My own changes\n");
  expect(digest(source)).toBe(original);
});
