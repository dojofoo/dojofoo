import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { afterEach, expect, it } from "vitest";
import { readMdxCourse } from "@dojofoo/course-sdk/testing";
import { CourseRun, practiceToken } from "./course-run";

const roots: string[] = [];
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })));
function files() {
  const root = mkdtempSync(resolve(tmpdir(), "dojo-hook-run-")); roots.push(root);
  const put = (file: string, text: string) => { mkdirSync(dirname(resolve(root, file)), { recursive: true }); writeFileSync(resolve(root, file), text); };
  return { root, put };
}
function fixture() {
  const { root, put } = files();
  put("index.mdx", "---\nid: course\n---\n# Course");
  put("chapters/topic/index.mdx", "---\nid: topic\n---\n# Topic");
  for (const id of ["first", "second"]) {
    const path = `chapters/topic/lessons/${id}`;
    put(`${path}/index.mdx`, `---\nid: ${id}\n---\n<Slides><Navigation /></Slides>\n\n<Hook id="advance" action="agent.allow.slide.finish" />`);
    put(`${path}/slides/01-start.mdx`, `---\nid: ${id}-start\n---\n# Start`);
    put(`${path}/slides/02-end.mdx`, `---\nid: ${id}-end\n---\n# End\n\n<Hook id="finish" action="agent.allow.lesson.finish" />`);
  }
  const course = readMdxCourse(root);
  return { root, course, run: new CourseRun(root, course, "trial") };
}

it("does not run hooks when reading; executes them on activation and restores grants without replay", async () => {
  const { root, course, run } = fixture();
  expect(run.read().hooks).toEqual({});
  await expect(run.request("lesson.finish", "agent", "first")).rejects.toThrow("current lesson");
  await run.activate("first-start");
  await expect(run.request("lesson.finish", "agent", "first")).rejects.toThrow("permission");
  await run.request("slide.finish", "agent");
  await run.activate("first-end");
  const before = run.read();
  expect(before.grants.first).toContain("lesson.finish");
  const resumed = new CourseRun(root, course, "trial");
  await resumed.activate("first-start");
  await resumed.activate("first-end");
  expect(resumed.read().hooks).toEqual(before.hooks);
  expect(resumed.read().events.filter(event => event.type === "hook.completed")).toHaveLength(2);
  await resumed.request("lesson.finish", "agent");
  expect(resumed.read().completed).toContain("first");
  expect(resumed.read().completed).not.toContain("topic");
});

it("keeps agent permissions inside their lesson and confirms parent completion only after all lessons", async () => {
  const { run } = fixture();
  await run.activate("first-end");
  await run.request("lesson.finish", "agent");
  await run.activate("second-start");
  await expect(run.request("lesson.finish", "agent")).rejects.toThrow("permission");
  await expect(run.request("lesson.finish", "agent", "first")).rejects.toThrow("current lesson");
  expect(run.read().completed).not.toContain("course");
  await run.activate("second-end");
  await run.request("lesson.finish", "agent");
  expect(run.read().completed).toEqual(expect.arrayContaining(["first", "second", "topic", "course"]));
  await run.request("lesson.finish", "agent");
  expect(run.read().events.filter(event => event.type === "lesson.completed" && event.section === "second")).toHaveLength(1);
});

it("deduplicates concurrent hook activation across controller instances", async () => {
  const { root, course, run } = fixture();
  await Promise.all([run.activate("first-end"), new CourseRun(root, course, "trial").activate("first-end")]);
  expect(run.read().events.filter(event => event.type === "hook.completed")).toHaveLength(2);
});

it("does not cache failed persistence and allows a later successful activation", async () => {
  const { root, run } = fixture();
  await run.activate("course");
  const directory = resolve(root, ".dojo/course-runs");
  chmodSync(directory, 0o500);
  try { await expect(run.activate("first-end")).rejects.toThrow(); }
  finally { chmodSync(directory, 0o700); }
  expect(run.read().hooks).toEqual({});
  await run.activate("first-end");
  expect(run.read().grants.first).toContain("lesson.finish");
});

it("rejects changed source revisions and isolates a fresh run", async () => {
  const { root, course, run } = fixture();
  await run.activate("first-end");
  expect(() => new CourseRun(root, { ...course, revision: "different" }, "trial").read()).toThrow("revision");
  expect(new CourseRun(root, course, "another-trial").read().grants).toEqual({});
});

it("keeps ancestor completion handlers active and acknowledges a dialog without replay on reload", async () => {
  const { root, course } = fixture();
  course.children[0].document.push({ kind: "component", name: "On", props: { event: "chapter.completed" }, children: [
    { kind: "component", name: "Dialog", props: { title: "Topic finished" }, children: [{ kind: "markdown", value: "You can revisit these lessons." }] },
  ] });
  const run = new CourseRun(root, course, "notifications");
  await run.activate("first-end"); await run.request("lesson.finish", "learner");
  expect(run.read().notifications).toEqual([]);
  await run.activate("second-end"); await run.request("lesson.finish", "learner");
  expect(run.read().notifications).toMatchObject([{ title: "Topic finished", section: "topic" }]);
  const id = run.read().notifications[0].id;
  await run.dismiss(id);
  const resumed = new CourseRun(root, course, "notifications");
  await resumed.activate("second-end"); await resumed.request("lesson.finish", "learner");
  expect(resumed.read().notifications).toEqual([]);
});

it("records explicit running and stale check states and rejects a superseded result", async () => {
  const { run } = fixture();
  await run.activate("first-start");
  await run.startCheck("first", "source-a");
  expect(run.read().checks.first).toMatchObject({ status: "running", sourceHash: "source-a" });
  const attempt = run.read().checks.first.id;
  await run.invalidateCheck("first");
  expect(run.read().checks.first.status).toBe("stale");
  await expect(run.recordCheck("first", { complete: true, total: 1, passed: 1, failed: 0, skipped: 0, tests: [] }, "source-a", attempt)).rejects.toThrow("superseded");
});

it("continues to the next lesson, crosses a chapter boundary, and stays at the end of the course", async () => {
  const { root, course } = fixture();
  const third = { ...course.children[0].children[0], id: "third", children: [] };
  course.children.push({ ...course.children[0], id: "next-topic", children: [third] });
  const run = new CourseRun(root, course, "progression");
  await run.activate("first-end");
  await run.request("lesson.finish", "learner", "first");
  expect(run.read().current).toBe("second-start");
  expect(run.read().completed).not.toContain("topic");
  await expect(run.request("lesson.finish", "learner", "first")).rejects.toThrow("current lesson");
  expect(run.read().completed).not.toContain("second");
  await run.activate("second-end");
  await run.request("lesson.finish", "learner", "second");
  expect(run.read().current).toBe("third");
  expect(run.read().completed).toContain("topic");
  expect(new CourseRun(root, course, "progression").read().current).toBe("third");
  await run.activate("third");
  await run.request("lesson.finish", "learner", "third");
  expect(run.read().current).toBe("third");
  expect(run.read().completed).toContain("course");
});

it("keeps completion and onward navigation uncommitted after a failed write", async () => {
  const { root, run } = fixture();
  await run.activate("first-end");
  const directory = resolve(root, ".dojo/course-runs");
  chmodSync(directory, 0o500);
  try { await expect(run.request("lesson.finish", "learner", "first")).rejects.toThrow(); }
  finally { chmodSync(directory, 0o700); }
  expect(run.read().current).toBe("first-end");
  expect(run.read().completed).not.toContain("first");
  await run.request("lesson.finish", "learner", "first");
  expect(run.read().current).toBe("second-start");
  expect(run.read().completed).toContain("first");
});

it("locks later lessons until their predecessor completes while keeping completed lessons readable", async () => {
  const { run } = fixture();
  await expect(run.select("second")).rejects.toThrow("locked");
  await expect(run.activate("second-end")).rejects.toThrow("locked");
  await run.activate("first-end");
  await run.request("lesson.finish", "learner", "first");
  await run.select("second");
  await run.select("first");
  expect(run.read().current).toBe("first");
});

it("keeps introductions separate from activity progress and restores the selected view", async () => {
  const { root, course } = fixture();
  course.children[0].children[0].intro = { title: "Before you begin" };
  const run = new CourseRun(root, course, "introduction");
  await run.select("first", "introduction");
  await run.activate("first");
  expect(new CourseRun(root, course, "introduction").read().view).toBe("introduction");
  await expect(run.request("lesson.finish", "learner")).rejects.toThrow("Continue to the activity");
  expect(run.read().completed).toEqual([]);
  await run.select("first", "activity");
  await run.activate("first-start");
  expect(run.read().view).toBe("activity");
  await expect(run.select("second", "introduction")).rejects.toThrow("locked");
});

async function analysisFixture(body: string) {
  const { root, put } = files();
  put("index.mdx", `---
id: ear
practice:
  view: PitchView
  settings: {}
  notify: review
  index: intervals.json
  analysis: measure.ts
  coaching: { group: intervals, metric: score, quality: quality, minimum: 1, threshold: 25 }
---
# Ear training`);
  put("chapters/music/index.mdx", "---\nid: music\n---\n# Music");
  put("chapters/music/lessons/identify/index.mdx", "---\nid: identify\nchallenges: { listen: Listen }\n---\n<PitchView />");
  put("views/PitchView.js", "export default function mount() {}");
  put("intervals.json", JSON.stringify({ piano: { targets: { third: "Pitch" }, drills: {}, analysis: { instrument: "piano" } } }));
  put("measure.ts", "function analyze(input: any) {" + body + "}");
  const course = readMdxCourse(root);
  const open = () => new CourseRun(root, course, "trial");
  const run = open();
  await run.select("identify");
  const ids = { run: "trial", revision: course.revision, lesson: "identify", challengeId: "listen" };
  const since = Date.now() - 1000;
  for (const context of ["piano", "violin"]) {
    run.observe({ ...ids, values: { context, samples: [{ atMs: since + 200, elapsedMs: 200, skills: ["intervals/third"], miss: false, overlap: false }] } });
  }
  await run.recordAttempt({ ...ids, values: { score: 1, quality: 1, cohort: 1 }, summary: "1",
    evidence: { since, context: "piano", counts: { third: 1 } } });
  return { root, put, open, run, state: await run.request("lesson.finish", "learner") };
}

it("runs a confined hook on one context and delivers a pending review once after reopening", async () => {
  const { open, state } = await analysisFixture(`
    if (input.requested) return { bySkill: { third: { heard: input.rows.length } } };
    return { priority: "Pitch", notify: true, insights: {
      instrument: input.config.instrument, samples: input.rows.length, host: [typeof process, typeof require, typeof fetch]
    } };`);
  expect(state.completed).toContain("identify");
  expect(state.coachingAlert).toBeUndefined();
  const run = open();
  const review = await run.review(state);
  expect(review?.insights).toEqual({ instrument: "piano", samples: 1, host: ["undefined", "undefined", "undefined"] });
  expect(review).not.toHaveProperty("rows");
  expect((await run.findPractice(state, ["third"])).matches[0]?.insights).toEqual({ heard: 1 });
  expect(run.read().coachingAlert).toBeUndefined();
  const delivered = await run.resolveReview();
  expect(delivered?.coachingAlert).toMatchObject({ reason: "review", target: "Pitch" });
  await run.acknowledgePractice(new Set([delivered!.coachingAlert!.id]));
  await open().resolveReview();
  expect(run.read().coachingAlert).toBeUndefined();
});

it("respects a watch disabled before the queued review is delivered", async () => {
  const { run, state } = await analysisFixture('return { priority: "Pitch", notify: true }');
  await run.coach({ sectionId: state.current, action: "practice.watch", setting: "off", token: practiceToken(state) });
  await run.resolveReview();
  expect(run.read().coachingAlert).toBeUndefined();
});

it.each(['return { priority: "Unknown", notify: true }', 'return { priority: "Pitch", notify: true, action: "lesson.finish" }', "while (true) {}"])(
  "preserves completion without advice for invalid or timed-out analysis (%s)", async body => {
    const { run } = await analysisFixture(body);
    await run.resolveReview();
    expect(run.read().completed).toContain("identify");
    expect(run.read().coachingAlert).toBeUndefined();
  },
);

it("binds the hook to the loaded revision and rejects a different file at execution", async () => {
  const { root, run, put } = await analysisFixture('return { priority: "Pitch", notify: true }');
  put("measure.ts", 'function analyze() { return { priority: "Pitch", notify: true } }');
  expect(readMdxCourse(root).revision).not.toBe(run.course.revision);
  await run.resolveReview();
  expect(run.read().coachingAlert).toBeUndefined();
});
