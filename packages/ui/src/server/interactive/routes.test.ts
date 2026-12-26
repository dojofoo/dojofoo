import { afterEach, describe, expect, it, vi } from "vitest";
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { observeWorkspacePath } from "@dojofoo/config/local-state";
import { app } from "../app";

const roots: string[] = [];
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });

const json = { "content-type": "application/json" };
type Snapshot = { dojo: string; step: number; complete: boolean; lessonId?: string; completedLessons: number; current: { id: string; type: string } | null;
  response: { answer: string; correct: boolean } | null; error?: string } & Record<string, unknown>;

/** A learner workspace with interactive courses `first` (current) and `second`; `recall`'s lesson asks one question */
function fixture() {
  const root = mkdtempSync(resolve(tmpdir(), "dojo-interactive-api-"));
  roots.push(root);
  vi.stubEnv("DOJOFOO_HOME", resolve(root, "state"));
  writeFileSync(resolve(root, ".dojorc"), JSON.stringify({ currentDojo: "first", currentKata: null, editor: null }));
  mkdirSync(resolve(root, ".dojo"), { recursive: true });
  writeFileSync(resolve(root, ".dojo/runtimes.json"), JSON.stringify({ agent: "opencode" }));
  for (const name of ["first", "second"]) {
    const dir = resolve(root, ".dojos", name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(resolve(dir, "dojo.json"), JSON.stringify({ mode: "interactive", name: `@test/${name}`, version: "1.0.0", description: `The ${name} course`, lessons: "lesson.json" }));
    writeFileSync(resolve(dir, "lesson.json"), JSON.stringify({ id: "intro", title: name, steps: [
      { id: "read", type: "present", title: "Read", content: "Remember this." },
      { id: "recall", type: "question", title: "Recall", prompt: "What?", answers: ["this"], explanation: "It was this." },
    ] }));
    writeFileSync(resolve(dir, "reference.svg"), `<svg>${name}</svg>`);
  }
  const workspaceId = observeWorkspacePath(root);
  /** The interactive API of one course, as its page calls it */
  const course = (courseId: string) => {
    const base = `/api/workspaces/${workspaceId}/courses/${courseId}/interactive`;
    const read = async () => await (await app.request(base)).json() as Snapshot;
    /** The page's Next: the progression of the step it shows */
    const next = async () => {
      const response = await app.request(`/api/workspaces/${workspaceId}/courses/${courseId}/lessons/${(await read()).current?.id}/progressions`, { method: "POST" });
      return { status: response.status, body: await response.json() as Snapshot };
    };
    const answer = async (text: string) => await (await app.request(`${base}/answer`, { method: "POST", headers: json, body: JSON.stringify({ answer: text }) })).json() as Snapshot;
    const select = async (material: { lessonId?: string; slideId?: string }) => {
      const response = await app.request(`${base}/material`, { method: "PUT", headers: json, body: JSON.stringify(material) });
      return { status: response.status, body: await response.json() as Snapshot };
    };
    return { base, read, next, answer, select };
  };
  return { root, workspaceId, course };
}

describe("an interactive course", () => {
  it("serves seekable video ranges within the requested course", async () => {
    const { root, course } = fixture();
    writeFileSync(resolve(root, ".dojos/second/demo.webm"), "0123456789");
    const get = (range: string) => app.request(course("second").base + "/asset?path=demo.webm", { headers: { range } });
    const part = await get("bytes=2-5");
    expect(part.status).toBe(206);
    expect(part.headers.get("content-range")).toBe("bytes 2-5/10");
    expect(await part.text()).toBe("2345");
    expect(await (await get("bytes=8-")).text()).toBe("89");
    expect(await (await get("bytes=-3")).text()).toBe("789");
    expect((await get("bytes=10-")).status).toBe(416);
    expect((await get("bytes=7-4")).status).toBe(416);
  });

  it("is addressed exactly, with its assets, while the old entry keeps serving the current course", async () => {
    const { root, workspaceId, course } = fixture();
    const second = course("second");
    expect(await second.read()).toMatchObject({ dojo: "second", complete: false });
    expect(await (await app.request(`${second.base}/asset?path=reference.svg`)).text()).toBe("<svg>second</svg>");
    vi.stubEnv("DOJO_PROJECT_ROOT", root);
    expect(await (await app.request("/api/interactive")).json()).toMatchObject({ dojo: "first", complete: false, workspaceId });
    expect((await app.request(second.base.replace("second", "missing"))).status).toBe(500);
    expect(await (await app.request(second.base.replace("second", "missing"))).json()).toMatchObject({ error: expect.stringContaining("Dojo manifest not found") });
  });

  it("shows the installed course's details apart from its lesson and step titles", async () => {
    const { course } = fixture();
    expect(await course("first").read()).toMatchObject({ title: "first", lessonTitle: "first",
      course: { name: "@test/first", version: "1.0.0", description: "The first course", lessons: 1 } });
  });

  it("keeps the presentation, the answer's feedback and the completion", async () => {
    const { course } = fixture();
    const first = course("first");
    expect(await first.read()).toMatchObject({ step: 0, complete: false, current: { id: "read" } });
    expect((await first.next()).body).toMatchObject({ step: 1, current: { id: "recall" } });
    expect(await first.answer("THIS")).toMatchObject({ step: 1, response: { answer: "THIS", correct: true } });
    expect((await first.read()).response).toEqual({ answer: "THIS", correct: true });
    expect((await first.next()).body).toMatchObject({ step: 2, complete: true, current: null });
  });

  it("moves past a question only through the progression route, once it is answered correctly", async () => {
    const { workspaceId, course } = fixture();
    const first = course("first");
    const progression = (stepId: string) => app.request(`/api/workspaces/${workspaceId}/courses/first/lessons/${stepId}/progressions`, { method: "POST" });
    expect((await first.next()).body).toMatchObject({ step: 1, current: { id: "recall" } });
    // Only the step the page shows moves on
    expect((await progression("read")).status).toBe(409);
    expect(await first.next()).toEqual({ status: 409, body: { error: "Answer the question correctly before continuing." } });
    expect(await first.answer("other")).toMatchObject({ response: { answer: "other", correct: false } });
    expect((await first.next()).status).toBe(409);
    expect(await first.answer("this")).toMatchObject({ step: 1, response: { correct: true } });
    expect(await first.read()).toMatchObject({ step: 1 });
    expect((await first.next()).body).toMatchObject({ step: 2, complete: true });
    expect((await app.request(`${first.base}/advance`, { method: "POST" })).status).toBe(404);
  });

  it("two installed courses progress independently, without changing the current course", async () => {
    const { root, course } = fixture();
    const second = course("second");
    expect((await second.next()).body).toMatchObject({ dojo: "second", step: 1 });
    await second.answer("this");
    expect((await second.next()).body.complete).toBe(true);
    expect(await course("first").read()).toMatchObject({ dojo: "first", step: 0, response: null });
    expect(JSON.parse(readFileSync(resolve(root, ".dojorc"), "utf8")).currentDojo).toBe("first");
  });

  it("keeps lessons stable while slides are navigated, and unlocks the next lesson only after a correct answer", async () => {
    const { root, course } = fixture();
    writeFileSync(resolve(root, ".dojos/first/lesson.json"), JSON.stringify({ id: "course", title: "Recall course", lessons: [
      { id: "first", title: "First lesson", slides: [
        { id: "read", type: "present", title: "Read", content: "One" },
        { id: "check", type: "question", title: "Check", prompt: "Which number?", answers: ["one"], explanation: "One" },
      ] },
      { id: "second", title: "Second lesson", slides: [{ id: "second-slide", type: "present", title: "Two", content: "Two" }] },
    ] }));
    const first = course("first");
    const opened = await first.read();
    expect(opened.title).toBe("Recall course");
    expect((opened.lessons as Array<{ title: string }>).map(lesson => lesson.title)).toEqual(["First lesson", "Second lesson"]);
    expect(await first.select({ lessonId: "second" })).toMatchObject({ status: 409, body: { error: expect.stringContaining("locked") } });
    await first.next();
    await first.answer("wrong");
    expect(await first.next()).toMatchObject({ status: 409, body: { error: expect.stringContaining("correctly") } });
    await first.answer("one");
    expect((await first.select({ slideId: "read" })).body.current?.id).toBe("read");
    expect((await first.select({ slideId: "check" })).body.response?.correct).toBe(true);
    expect((await first.next()).body).toMatchObject({ title: "Recall course", lessonTitle: "Second lesson", step: 0 });
    expect((await first.select({ lessonId: "first" })).body.lessonTitle).toBe("First lesson");
    expect((await first.read()).completedLessons).toBe(1);
    expect((await first.select({})).status).toBe(422);
  });

  it("requires explicit completion before unlocking the next documentation chapter", async () => {
    const { root, course } = fixture();
    cpSync(new URL("../../../../../courses/how-to-run-a-dojo", import.meta.url), resolve(root, ".dojos/how-to-run-a-dojo"), { recursive: true });
    const tour = course("how-to-run-a-dojo");
    expect((await app.request("/api/control/courses/how-to-run-a-dojo")).status).toBe(200);
    expect(await tour.read()).toMatchObject({ format: "mdx-slides", completedLessons: 0 });
    expect((await app.request(`${tour.base}/review`, { method: "POST", headers: { origin: "https://unrelated.example" } })).status).toBe(403);
    const finish = (id: string) => app.request(`${tour.base}/chapters/${id}/completion`, { method: "POST" });
    expect((await finish("01-start")).status).toBe(409);
    expect(await tour.select({ lessonId: "02-learners" })).toMatchObject({ status: 409 });
    await tour.next(); await tour.next();
    expect(await tour.read()).toMatchObject({ chapterComplete: false, completedLessons: 0 });
    expect((await finish("01-start")).status).toBe(200);
    expect((await finish("01-start")).status).toBe(200);
    expect(await tour.read()).toMatchObject({ chapterComplete: true, completedLessons: 1, complete: false });
    expect((await tour.select({ lessonId: "04-authors" })).status).toBe(200);
  });

  it("keeps the learner's position when the bundled course moved from steps to lessons", async () => {
    const { root, course } = fixture();
    writeFileSync(resolve(root, ".dojos/first/lesson.json"), JSON.stringify({ id: "legacy", title: "Legacy", legacySteps: ["a", "b"], lessons: [
      { id: "one", title: "One", slides: [{ id: "a", title: "A", type: "present", content: "One" }] },
      { id: "two", title: "Two", slides: [{ id: "b", title: "B", type: "present", content: "Two" }] },
    ] }));
    writeFileSync(resolve(root, ".dojo/interactive.json"), JSON.stringify({ version: 1, courses: { first: { step: 1, answers: {} } } }));
    expect(await course("first").read()).toMatchObject({ lessonId: "two", step: 0, complete: false });
  });

  it("the removed conversation, configuration and messages routes answer 404", async () => {
    const { course } = fixture();
    const { base } = course("second");
    for (const [method, path] of [["GET", "/conversation"], ["PUT", "/configuration/harness"], ["PUT", "/configuration/model"], ["POST", "/messages"]] as const) {
      const response = await app.request(`${base}${path}`, { method, headers: json, ...(method === "GET" ? {} : { body: "{}" }) });
      expect(response.status, `${method} ${path}`).toBe(404);
    }
    expect((await app.request(base)).status).toBe(200);
  });
});
