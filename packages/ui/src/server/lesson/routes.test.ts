import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readDojoRc } from "@dojofoo/config";
import { observeWorkspacePath } from "@dojofoo/config/local-state";
import * as preparation from "@dojofoo/config/project-preparation";
import { app } from "../app";

// The real CLI unless a test scripts its answer
vi.mock("node:child_process", async importOriginal => {
  const actual = await importOriginal<typeof import("node:child_process")>();
  return { ...actual, execFile: vi.fn(actual.execFile) };
});
const roots: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

/** The check the CLI reports for a lesson with one passing test */
const passingCheck = () => {
  vi.spyOn(preparation, "prepareWorkspace").mockResolvedValue(undefined as never);
  vi.mocked(execFile).mockImplementationOnce(((_command: string, _args: string[], _options: unknown, done: (error: null, stdout: string) => void) => {
    done(null, JSON.stringify({ total: 1, passed: 1, failed: 0, tests: [{ name: "answers", status: "passed" }], error: null }));
    return {};
  }) as never);
};

/** A workspace whose current course is `starter`, with a second kata course `other` last active on its second lesson */
function twoCourses() {
  const root = mkdtempSync(join(tmpdir(), "dojofoo-current-course-"));
  roots.push(root);
  writeFileSync(resolve(root, ".dojorc"), JSON.stringify({ currentDojo: "starter", currentKata: "001-first", editor: null,
    progress: { starter: { completed: [], lastActive: "001-first" }, other: { completed: ["001-first"], lastActive: "002-second" } } }));
  for (const course of ["starter", "other"]) {
    const lessons = ["001-first", "002-second"];
    for (const lesson of lessons) {
      mkdirSync(resolve(root, ".dojos", course, "katas", lesson), { recursive: true });
      writeFileSync(resolve(root, ".dojos", course, "katas", lesson, "SENSEI.md"), `# ${lesson}\n\nPractice.`);
      writeFileSync(resolve(root, ".dojos", course, "katas", lesson, "solution.ts"), "export const answer = 0;\n");
    }
    writeFileSync(resolve(root, ".dojos", course, "dojo.yaml"), [`name: '@test/${course}'`, "version: 1.0.0", `description: The ${course} course.`, "test: echo ok", "katas:",
      ...lessons.flatMap(lesson => [`  - name: ${lesson}`, `    template: katas/${lesson}/solution.ts`])].join("\n"));
  }
  mkdirSync(resolve(root, ".dojo"));
  writeFileSync(resolve(root, ".dojo/runtimes.json"), JSON.stringify({ agent: "opencode" }));
  vi.stubEnv("DOJOFOO_HOME", resolve(root, "state"));
  const workspaceId = observeWorkspacePath(root, { kind: "learner" });
  const lesson = (course: string, lesson: string, path = "", init?: RequestInit) =>
    app.request(`/api/workspaces/${workspaceId}/courses/${course}/lessons/${lesson}${path}`, init);
  const save = (course: string, lessonId: string, content: string) => lesson(course, lessonId, "/files/solution", { method: "PUT",
    headers: { "content-type": "application/json" }, body: JSON.stringify({ content }) });
  return { root, workspaceId, lesson, save };
}

describe("reading a lesson", () => {
  it("never opens a conversation, with or without prepare", async () => {
    const { root, lesson } = twoCourses();
    const plain = await (await lesson("starter", "001-first")).json();
    const prepared = await (await lesson("starter", "001-first", "?prepare=true")).json();
    expect(prepared).toEqual(plain);
    expect(plain).toMatchObject({ dojo: "starter", kata: "001-first", harness: "opencode" });
    for (const field of ["sessionId", "model", "harnesses", "messages", "checkpointed"]) expect(plain).not.toHaveProperty(field);
    expect(existsSync(resolve(root, ".dojo/web.json"))).toBe(false);
    // The conversation routes of the ACP lesson are gone
    for (const [method, path] of [["GET", "/messages"], ["POST", "/messages"], ["POST", "/sessions"], ["PUT", "/configuration/model"]]) {
      expect((await lesson("starter", "001-first", path, { method })).status).toBe(404);
    }
  });

  it("presents the first lesson of a fresh course without a current kata", async () => {
    const { root, lesson } = twoCourses();
    writeFileSync(resolve(root, ".dojorc"), JSON.stringify({ currentDojo: "starter", currentKata: null, editor: "code", progress: {} }));
    expect(await (await lesson("starter", "001-first")).json()).toMatchObject({ kata: "001-first", state: "not-started", isCurrent: true,
      code: "export const answer = 0;\n", starterCode: "export const answer = 0;\n" });
  });

  it("shows the installed course's details for the learner card", async () => {
    const { lesson } = twoCourses();
    expect(await (await lesson("starter", "001-first")).json()).toMatchObject({
      course: { name: "@test/starter", version: "1.0.0", description: "The starter course.", lessons: 2 }, harness: "opencode" });
  });

  it("carries authored chapter identities into the lesson navigation", async () => {
    const { root, lesson } = twoCourses();
    writeFileSync(resolve(root, ".dojos/starter/dojo.yaml"), "name: '@test/starter'\nversion: 1.0.0\ndescription: Chapter course\ntest: echo ok\nchapters:\n"
      + "  - id: foundations\n    title: Foundations\n    path: katas/001-first\n    lessons:\n      - id: 001-first\n        template: katas/001-first/solution.ts\n"
      + "  - id: advanced\n    title: Advanced\n    path: katas/002-second\n    lessons:\n      - id: 002-second\n        template: katas/002-second/solution.ts\n");
    const read = await (await lesson("starter", "001-first")).json();
    expect(read.course.chapters.map((chapter: { title: string }) => chapter.title)).toEqual(["Foundations", "Advanced"]);
    expect(read.lessons.map((entry: { chapter?: { id: string } }) => entry.chapter?.id)).toEqual(["foundations", "advanced"]);
  });

  it("shows the course README and chapter and lesson introductions, not Sensei's guidance", async () => {
    const { root, lesson } = twoCourses();
    const course = resolve(root, ".dojos/starter");
    writeFileSync(resolve(course, "katas/001-first/SENSEI.md"), "# First lesson\n\nBegin here.");
    writeFileSync(resolve(course, "README.md"), "# Course overview\n\nLearn to make decisions.");
    mkdirSync(resolve(course, "src"));
    writeFileSync(resolve(course, "src/INTRO.md"), "# Default\n\nMeet the first chapter.");
    writeFileSync(resolve(course, "katas/001-first/INTRO.mdx"), "# First lesson\n\nThis is the learner-facing goal.");
    const read = await (await lesson("starter", "001-first")).json();
    expect(read.course.intro.content).toContain("Course overview");
    expect(read.chapter.intro.content).toContain("Meet the first chapter");
    expect(read.intro).toMatchObject({ path: "katas/001-first/INTRO.mdx", format: "mdx" });
    expect(read.briefing).toContain("learner-facing goal");
    expect(read.briefing).not.toContain("Begin here");
  });

  it("ignores the conversation threads an earlier lesson page kept in web.json", async () => {
    const { root, lesson } = twoCourses();
    writeFileSync(resolve(root, ".dojo/web.json"), JSON.stringify({ version: 4, threads: { "starter/001-first": { sessionId: "missing-thread", harness: "opencode",
      contractHash: "", aliases: [] } }, results: {}, checkpoints: {} }));
    expect(await (await lesson("starter", "001-first")).json()).toMatchObject({ kata: "001-first", harness: "opencode" });
    expect(await (await lesson("starter", "001-first", "/files/solution")).json()).toMatchObject({ attributes: { content: "export const answer = 0;\n" } });
  });
});

describe("saving a lesson's file", () => {
  it("makes the current course's lesson the active one", async () => {
    const { root, save } = twoCourses();
    writeFileSync(resolve(root, ".dojorc"), JSON.stringify({ currentDojo: "starter", currentKata: null, editor: "code", progress: {} }));
    expect((await save("starter", "001-first", "export const answer = 1;\n")).status).toBe(200);
    expect(readDojoRc(root)).toMatchObject({ currentKata: "001-first", progress: { starter: { completed: [], lastActive: "001-first" } } });
    expect(readFileSync(resolve(root, "katas/001-first/solution.ts"), "utf8")).toBe("export const answer = 1;\n");
  });

  it("in a course that is not current, records its last active lesson but leaves the current kata", async () => {
    const { root, save } = twoCourses();
    expect((await save("other", "002-second", "export const second = 2;\n")).status).toBe(200);
    expect(readDojoRc(root)).toMatchObject({ currentDojo: "starter", currentKata: "001-first", progress: { other: { lastActive: "002-second" } } });
    expect(readFileSync(resolve(root, "katas/002-second/solution.ts"), "utf8")).toBe("export const second = 2;\n");
  });
});

describe("a course that is not current (D30)", () => {
  it("serves its checks and files", async () => {
    const { root, lesson, save } = twoCourses();
    expect((await save("other", "001-first", "export const answer = 42;\n")).status).toBe(200);
    // Before any check, the course that is not current has no result
    const before = await lesson("other", "001-first", "/checks");
    expect(before.status).toBe(200);
    expect(await before.json()).toEqual({ data: [] });
    passingCheck();
    expect((await lesson("other", "001-first", "/checks", { method: "POST" })).status).toBe(201);
    const checks = await lesson("other", "001-first", "/checks");
    expect(checks.status).toBe(200);
    expect(await checks.json()).toEqual({ data: [{ type: "checks", id: "latest", attributes: expect.objectContaining({ passed: 1, failed: 0, total: 1, complete: true }) }] });
    const file = await lesson("other", "001-first", "/files/solution");
    expect(file.status).toBe(200);
    expect(await file.json()).toMatchObject({ type: "lesson-files", id: "solution",
      attributes: { content: "export const answer = 42;\n", starterContent: "export const answer = 0;\n" } });
    expect(readDojoRc(root)).toMatchObject({ currentDojo: "starter" });
  });

  it("is opened and checked with its own course, leaving the CLI's selection byte for byte", async () => {
    const { root, lesson } = twoCourses();
    const selection = readFileSync(resolve(root, ".dojorc"), "utf8");
    const opened = await lesson("other", "001-first", "?prepare=false");
    expect(opened.status).toBe(200);
    expect(await opened.json()).toMatchObject({ dojo: "other", kata: "001-first", courseCurrent: false });
    expect(readFileSync(resolve(root, ".dojorc"), "utf8")).toBe(selection);
    passingCheck();
    const checked = await lesson("other", "001-first", "/checks", { method: "POST" });
    expect(checked.status).toBe(201);
    expect(await checked.json()).toMatchObject({ data: { attributes: { complete: true }, meta: { observation: { report: { complete: true } } } } });
    expect(vi.mocked(execFile).mock.calls.at(-1)?.[1]).toEqual(expect.arrayContaining(["kata", "001-first", "--check", "--course", "other", "--reporter=json"]));
    expect(readDojoRc(root)).toMatchObject({ currentDojo: "starter", currentKata: "001-first" });
    expect(await (await lesson("starter", "001-first", "?prepare=false")).json()).toMatchObject({ courseCurrent: true });
  });

  it("becomes current with its last active lesson", async () => {
    const { root, workspaceId, lesson } = twoCourses();
    const response = await app.request(`/api/workspaces/${workspaceId}/courses/other/current`, { method: "POST" });
    expect(response.status).toBe(204);
    expect(readDojoRc(root)).toMatchObject({ currentDojo: "other", currentKata: "002-second" });
    // Its lessons now read as the current course's
    expect(await (await lesson("other", "002-second", "?prepare=false")).json()).toMatchObject({ courseCurrent: true });
  });

  it("becoming current refuses a foreign Origin", async () => {
    const { root, workspaceId } = twoCourses();
    const current = (origin: string) => app.request(`http://localhost/api/workspaces/${workspaceId}/courses/other/current`, { method: "POST", headers: { Origin: origin } });
    expect((await current("https://foreign.invalid")).status).toBe(403);
    expect(readDojoRc(root)).toMatchObject({ currentDojo: "starter", currentKata: "001-first" });
    // The page's own origin may
    expect((await current("http://localhost")).status).toBe(204);
  });
});

it("a check waits for the workspace's setup, and a failed setup is the check's failure", async () => {
  const { lesson } = twoCourses();
  vi.spyOn(preparation, "prepareWorkspace").mockRejectedValue(new Error("Course setup failed"));
  const response = await lesson("starter", "001-first", "/checks", { method: "POST" });
  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: "Course setup failed" });
  expect(vi.mocked(execFile).mock.calls.filter(call => (call[1] as string[]).includes("--check"))).toEqual([]);
});
