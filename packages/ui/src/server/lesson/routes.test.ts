import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { readDojoRc } from "@dojofoo/config";
import { observeWorkspacePath } from "@dojofoo/config/local-state";
import * as preparation from "@dojofoo/config/project-preparation";
import { lessonRoutes } from "./routes";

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
const passingCheck = () => vi.mocked(execFile).mockImplementationOnce(((_command: string, _args: string[], _options: unknown, done: (error: null, stdout: string) => void) => {
  done(null, JSON.stringify({ total: 1, passed: 1, failed: 0, tests: [{ name: "answers", status: "passed" }], error: null }));
  return {};
}) as never);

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
    writeFileSync(resolve(root, ".dojos", course, "dojo.yaml"), [`name: '@test/${course}'`, "version: 1.0.0", "description: Katas", "test: echo ok", "katas:",
      ...lessons.flatMap(lesson => [`  - name: ${lesson}`, `    template: katas/${lesson}/solution.ts`])].join("\n"));
  }
  vi.stubEnv("DOJOFOO_HOME", resolve(root, "state"));
  return { root, workspaceId: observeWorkspacePath(root, { kind: "learner" }) };
}

it("GET a lesson ignores prepare and never opens a conversation", async () => {
  const { root, workspaceId } = twoCourses();
  const plain = await (await lessonRoutes.request(`/${workspaceId}/courses/starter/lessons/001-first`)).json();
  const prepared = await (await lessonRoutes.request(`/${workspaceId}/courses/starter/lessons/001-first?prepare=true`)).json();
  expect(prepared).toEqual(plain);
  expect(plain).toMatchObject({ dojo: "starter", kata: "001-first", harness: expect.any(String) });
  for (const field of ["sessionId", "model", "harnesses", "messages", "checkpointed"]) expect(plain).not.toHaveProperty(field);
  expect(existsSync(resolve(root, ".dojo/web.json"))).toBe(false);
  // The conversation routes of the ACP lesson are gone
  for (const [method, path] of [["GET", "messages"], ["POST", "messages"], ["POST", "sessions"], ["PUT", "configuration/model"]]) {
    expect((await lessonRoutes.request(`/${workspaceId}/courses/starter/lessons/001-first/${path}`, { method })).status).toBe(404);
  }
});

it("GET checks and files serve a course that is not current", async () => {
  const { root, workspaceId } = twoCourses();
  const saved = await lessonRoutes.request(`/${workspaceId}/courses/other/lessons/001-first/files/solution`, { method: "PUT",
    headers: { "content-type": "application/json" }, body: JSON.stringify({ content: "export const answer = 42;\n" }) });
  expect(saved.status).toBe(200);
  // Before any check, the course that is not current has no result
  const before = await lessonRoutes.request(`/${workspaceId}/courses/other/lessons/001-first/checks`);
  expect(before.status).toBe(200);
  expect(await before.json()).toEqual({ data: [] });
  vi.spyOn(preparation, "prepareWorkspace").mockResolvedValue(undefined as never);
  passingCheck();
  expect((await lessonRoutes.request(`/${workspaceId}/courses/other/lessons/001-first/checks`, { method: "POST" })).status).toBe(201);
  const checks = await lessonRoutes.request(`/${workspaceId}/courses/other/lessons/001-first/checks`);
  expect(checks.status).toBe(200);
  expect(await checks.json()).toEqual({ data: [{ type: "checks", id: "latest", attributes: expect.objectContaining({ passed: 1, failed: 0, total: 1, complete: true }) }] });
  const file = await lessonRoutes.request(`/${workspaceId}/courses/other/lessons/001-first/files/solution`);
  expect(file.status).toBe(200);
  expect(await file.json()).toMatchObject({ type: "lesson-files", id: "solution",
    attributes: { content: "export const answer = 42;\n", starterContent: "export const answer = 0;\n" } });
  expect(readDojoRc(root)).toMatchObject({ currentDojo: "starter" });
});

it("POST current makes the course current with its last active lesson", async () => {
  const { root, workspaceId } = twoCourses();
  const response = await lessonRoutes.request(`/${workspaceId}/courses/other/current`, { method: "POST" });
  expect(response.status).toBe(204);
  expect(readDojoRc(root)).toMatchObject({ currentDojo: "other", currentKata: "002-second" });
  // Its lessons now read as the current course's
  expect(await (await lessonRoutes.request(`/${workspaceId}/courses/other/lessons/002-second?prepare=false`)).json()).toMatchObject({ courseCurrent: true });
});

it("POST current refuses a foreign Origin", async () => {
  const { root, workspaceId } = twoCourses();
  const response = await lessonRoutes.request(`http://localhost/${workspaceId}/courses/other/current`, { method: "POST", headers: { Origin: "https://foreign.invalid" } });
  expect(response.status).toBe(403);
  expect(readDojoRc(root)).toMatchObject({ currentDojo: "starter", currentKata: "001-first" });
  // The page's own origin may
  expect((await lessonRoutes.request(`http://localhost/${workspaceId}/courses/other/current`, { method: "POST", headers: { Origin: "http://localhost" } })).status).toBe(204);
});

it("opening and checking a lesson of another course leaves currentDojo unchanged (D30)", async () => {
  const { root, workspaceId } = twoCourses();
  const lesson = await lessonRoutes.request(`/${workspaceId}/courses/other/lessons/001-first?prepare=false`);
  expect(lesson.status).toBe(200);
  expect(await lesson.json()).toMatchObject({ dojo: "other", kata: "001-first", courseCurrent: false });
  vi.spyOn(preparation, "prepareWorkspace").mockResolvedValue(undefined as never);
  passingCheck();
  const checked = await lessonRoutes.request(`/${workspaceId}/courses/other/lessons/001-first/checks`, { method: "POST" });
  expect(checked.status).toBe(201);
  expect(readDojoRc(root)).toMatchObject({ currentDojo: "starter", currentKata: "001-first" });
  expect(await (await lessonRoutes.request(`/${workspaceId}/courses/starter/lessons/001-first?prepare=false`)).json()).toMatchObject({ courseCurrent: true });
});
