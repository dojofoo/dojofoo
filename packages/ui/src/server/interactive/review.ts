import { courseEvalsEnabled } from "../../lib/course-evals";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { dojoDir, readCourseManifest } from "@dojofoo/config";
import { readSlideLessons } from "@dojofoo/course-sdk/testing";
import { scoreSlideTrial, type SlideTrial, type SlideTrialEvent } from "../../lib/slide-trial";
import { getInteractiveLesson, type InteractiveSnapshot } from "./service";
import { courseTelemetryEnabled, exportSlideTrial } from "./telemetry";

const directoryFor = (root: string, course: string) => resolve(root, ".dojo", "reviews", createHash("sha256").update(course).digest("hex"));
const pathFor = (root: string, course: string) => resolve(directoryFor(root, course), "active.json");
const progress = (snapshot: InteractiveSnapshot) => ({ step: snapshot.step, completed: snapshot.completedLessons, chapterComplete: Boolean(snapshot.chapterComplete),
  chapter: snapshot.lessonId, slide: snapshot.current?.id });
function save(root: string, trial: SlideTrial) {
  const path = pathFor(root, trial.course);
  mkdirSync(directoryFor(root, trial.course), { recursive: true });
  writeFileSync(resolve(directoryFor(root, trial.course), `${trial.id}.json`), `${JSON.stringify(trial, null, 2)}\n`);
  writeFileSync(path, `${JSON.stringify(trial, null, 2)}\n`);
}
export function readSlideTrial(root: string, course: string): SlideTrial | null {
  const path = pathFor(root, course);
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null;
}
/** Local browser runner attaches its own verified results; learner content cannot submit scores. */
export function attachSlideBrowserChecks(root: string, course: string, runId: string, checks: NonNullable<SlideTrial["browserChecks"]>): void {
  const trial = readSlideTrial(root, course);
  if (!trial || trial.id !== runId) throw new Error("The recorded run changed during the browser trial.");
  trial.browserChecks = checks;
  save(root, trial);
}
export function startSlideTrial(root: string, course: string): SlideTrial {
  const snapshot = getInteractiveLesson(root, course);
  if (snapshot.format !== "mdx-slides") throw new Error("This review requires an MDX slide course.");
  const hash = createHash("sha256"); const source = dojoDir(root, course);
  function walk(dir: string) {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const path = resolve(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) hash.update(relative(source, path)).update(readFileSync(path));
    }
  }
  walk(source);
  const manifest = readCourseManifest(root, course);
  if (manifest.mode !== "interactive") throw new Error("This review requires an interactive course.");
  const material = Object.fromEntries(readSlideLessons(source, manifest.lessons).flatMap(chapter => chapter.slides.map(slide =>
    [`${chapter.id}/${slide.id}`, { path: slide.content, content: readFileSync(resolve(source, slide.content), "utf8") }])));
  const trial: SlideTrial = { version: 1, id: randomUUID(), course, revision: hash.digest("hex"), startedAt: new Date().toISOString(), material, events: [], findings: [] };
  save(root, trial);
  return recordSlideAction(root, course, "open", snapshot, snapshot)!;
}
export function recordSlideAction(root: string, course: string, action: SlideTrialEvent["action"], before: InteractiveSnapshot, after: InteractiveSnapshot, error?: string): SlideTrial | null {
  const trial = readSlideTrial(root, course);
  if (!trial) return null;
  trial.events.push({ id: randomUUID(), at: new Date().toISOString(), action, chapter: before.lessonId, slide: before.current?.id ?? "",
    before: progress(before), after: progress(after), ...(error ? { error } : {}) });
  trial.findings = scoreSlideTrial(trial.events);
  save(root, trial);
  return trial;
}

export function withSlideRecording(root: string, course: string, action: "navigate" | "finish", run: () => InteractiveSnapshot): InteractiveSnapshot {
  if (!courseEvalsEnabled) return run();
  const before = getInteractiveLesson(root, course);
  let after: InteractiveSnapshot;
  try { after = run(); }
  catch (cause) {
    recordSlideAction(root, course, action, before, getInteractiveLesson(root, course), cause instanceof Error ? cause.message : "Action failed");
    throw cause;
  }
  recordSlideAction(root, course, action, before, after);
  return after;
}

export function recordSlideResume(root: string, course: string, current: InteractiveSnapshot): void {
  const last = readSlideTrial(root, course)?.events.at(-1);
  if (!last) return;
  const before = { ...current, step: last.after.step, completedLessons: last.after.completed, chapterComplete: last.after.chapterComplete,
    lessonId: last.after.chapter ?? current.lessonId,
    current: current.current ? { ...current.current, id: last.after.slide ?? current.current.id } : null };
  recordSlideAction(root, course, "resume", before, current);
}

const exportsInFlight = new Map<string, ReturnType<typeof exportSlideTrial>>();
export async function exportRecordedSlideTrial(root: string, course: string): ReturnType<typeof exportSlideTrial> {
  if (!courseTelemetryEnabled()) return { status: "disabled" };
  const key = pathFor(root, course);
  const pending = exportsInFlight.get(key);
  if (pending) return pending;
  const trial = readSlideTrial(root, course);
  if (!trial) throw new Error("Record a trial before exporting it.");
  const fingerprint = createHash("sha256").update(JSON.stringify([trial.events, trial.findings, trial.browserChecks])).digest("hex");
  if (trial.exported?.fingerprint === fingerprint) return { status: "exported", traceId: trial.exported.traceId, url: trial.exported.url };
  const operation = exportSlideTrial(trial).then(result => {
    if (result.status === "exported") {
      const current = readSlideTrial(root, course);
      if (current?.id === trial.id) { current.exported = { fingerprint, traceId: result.traceId, url: result.url }; save(root, current); }
    }
    return result;
  }).finally(() => exportsInFlight.delete(key));
  exportsInFlight.set(key, operation);
  return operation;
}
