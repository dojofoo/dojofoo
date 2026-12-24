import { chmodSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { advanceInteractiveLesson, completeSlideChapter, getInteractiveLesson, selectInteractiveMaterial } from "./service";

const roots: string[] = [];
afterEach(() => { vi.unstubAllEnvs(); for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });
function fixture() {
  const root = mkdtempSync(resolve(tmpdir(), "dojo-mdx-course-")); roots.push(root);
  vi.stubEnv("DOJOFOO_HOME", resolve(root, "state"));
  const course = resolve(root, ".dojos/tour");
  mkdirSync(course, { recursive: true });
  writeFileSync(resolve(course, "dojo.yaml"), 'mode: interactive\nname: tour\ntitle: Tour\nversion: 1.0.0\nlessons: chapters\ndescription: A slide tour\n');
  writeFileSync(resolve(root, ".dojorc"), JSON.stringify({ currentDojo: "tour" }));
  for (const [id, title, requires] of [["01-start", "Start here", ""], ["02-learn", "For learners", "requires: ../01-start\n"], ["03-author", "For authors", "requires: ../01-start\n"]]) {
    const dir = resolve(course, "chapters", id); mkdirSync(dir, { recursive: true });
    writeFileSync(resolve(dir, "LESSON.mdx"), `---\ntitle: ${title}\n${requires}---\n\n<Slides slides={["./one.md", "./two.md"]} />\n`);
    writeFileSync(resolve(dir, "one.md"), `# ${title}\n\nFirst material.`);
    writeFileSync(resolve(dir, "two.md"), `# Summary\n\n- Read\n- Finish explicitly`);
  }
  return { root, course };
}

it("uses authored MDX components and explicit, idempotent completion with independent role chapters", () => {
  const { root } = fixture();
  expect(getInteractiveLesson(root)).toMatchObject({ format: "mdx-slides", lessonId: "01-start", complete: false, completedLessons: 0 });
  expect(() => completeSlideChapter(root, "01-start")).toThrow("final slide");
  expect(() => selectInteractiveMaterial(root, { lessonId: "02-learn" })).toThrow("locked");
  const final = advanceInteractiveLesson(root);
  expect(final).toMatchObject({ step: 1, completedLessons: 0, current: { type: "present", title: "Summary" } });
  expect(() => advanceInteractiveLesson(root)).toThrow("Finish chapter");
  const completed = completeSlideChapter(root, "01-start");
  expect(completed).toMatchObject({ lessonId: "01-start", chapterComplete: true, completedLessons: 1, complete: false });
  expect(completed.lessons.map(item => item.state)).toEqual(["done", undefined, undefined]);
  expect(completeSlideChapter(root, "01-start")).toMatchObject({ chapterComplete: true, completedLessons: 1, step: 1 });
  expect(getInteractiveLesson(root)).toMatchObject({ chapterComplete: true, completedLessons: 1, step: 1 });
  expect(selectInteractiveMaterial(root, { lessonId: "03-author" })).toMatchObject({ lessonId: "03-author", step: 0 });
  advanceInteractiveLesson(root); completeSlideChapter(root, "03-author");
  expect(getInteractiveLesson(root)).toMatchObject({ completedLessons: 2, complete: false });
  selectInteractiveMaterial(root, { lessonId: "02-learn" }); advanceInteractiveLesson(root); completeSlideChapter(root, "02-learn");
  expect(getInteractiveLesson(root)).toMatchObject({ complete: true, completedLessons: 3 });
  expect(selectInteractiveMaterial(root, { lessonId: "01-start" })).toMatchObject({ chapterComplete: true, step: 0 });
});

it("does not report completion when persistence fails", () => {
  const { root } = fixture(); advanceInteractiveLesson(root);
  chmodSync(resolve(root, ".dojo"), 0o500);
  try { expect(() => completeSlideChapter(root, "01-start")).toThrow(); }
  finally { chmodSync(resolve(root, ".dojo"), 0o700); }
  expect(getInteractiveLesson(root)).toMatchObject({ step: 1, completedLessons: 0, complete: false });
});

it("rejects course escapes, computed MDX props, and invalid prerequisites", () => {
  const { root, course } = fixture();
  const path = resolve(course, "chapters/01-start/LESSON.mdx");
  for (const body of [
    '<Slides slides={["../../../../outside.md"]} />',
    '<Slides slides={getSlides()} />',
    '---\ntitle: Start\nrequires: ../missing\n---\n<Slides slides={["./one.md"]} />',
  ]) {
    writeFileSync(path, body);
    expect(() => getInteractiveLesson(root)).toThrow();
  }
});
