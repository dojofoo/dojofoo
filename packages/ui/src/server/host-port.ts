import { courseEvalsEnabled } from "../lib/course-evals";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "@dojofoo/harness/client";
import { createHostPortServer, hostPortAnswer, HostPortFailure, type HostPortHandlers, type HostPortMethod } from "@dojofoo/harness/host-port";
import type { AgentEndpoint, DefaultSessionRequest, DefaultSessionResponse, SessionRecord } from "@dojofoo/harness/api";
import { dojoDir, readCourseManifest, readDojoMd } from "@dojofoo/config";
import { dojoTags, tagged, type AgentId, type EvaluationTrialStatus, type InteractiveContext, type KataContext, type LessonCheck, type LessonNavigation, type Persona, type SenseiContext, type SenseiSessionInfo, type SessionModelInfo } from "@dojofoo/protocol";
import { applyLifecycle, type TurnOutcome } from "./agent-session/lifecycle";
import { captureLearnerEvidence } from "./agent-session/evidence";
import { dropHeld, markSeen, runLessonCheck, sendHeld, sendServerTurn } from "./agent-session/check-reports";
import { senseiTurn } from "./lesson/instructions";
import { courseEvidence } from "./agent-session/evidence";
import { guardedLesson, verifyWindow } from "./agent-session/guard";
import { notifyPage, pageKeyOf } from "./agent-session/notify";
import { readRecords } from "./agent-session/records";
import { advanceLesson, dojoLessonContext, dojoLessonFragment, latestObservationId, lessonSource, markLessonIntroduced, readLesson, saveObservation } from "./lesson/service";
import { resolveWorkspaceId } from "./control/workspace";
import { getInteractiveLesson } from "./interactive/service";
import { sectionRun } from "./interactive/section-service";
import { practiceToken } from "./interactive/course-run";
import { introductionMaterial } from "../lib/teaching-document";
import { loopbackOrigin } from "./loopback";
import { evaluations } from "./evaluation/evaluations";

/** Where persona hosts reach the host port: the UI server's loopback origin. */
export function hostPortUrl(environment: NodeJS.ProcessEnv = process.env): string {
  return `${loopbackOrigin(environment)}/api/host-port`;
}

/** A running persona host: its secret, where it serves, and the coding agent it runs (decision 30). `openDefault` is its AgentRuntime's
 *  get-or-create, which a settle's replacement uses (D28). */
type Host = { secret: string; endpoint: AgentEndpoint; agent?: AgentId; openDefault?: (request: DefaultSessionRequest) => Promise<DefaultSessionResponse> };
const hostsKey = Symbol.for("dojofoo.host-port.hosts");
// Process-global: route modules may be loaded twice by the dev runner
const hosts = ((globalThis as Record<symbol, unknown>)[hostsKey] ??= new Map<string, Host>()) as Map<string, Host>;
const hostKey = (workspaceId: string, persona: Persona) => `${workspaceId}\0${persona}`;

/** Each host start registers its secret, which authenticates its host-port calls, until it exits or closes. */
export function registerHost(workspaceId: string, persona: Persona, host: Host): void {
  hosts.set(hostKey(workspaceId, persona), host);
}
/** The running host of (workspace, persona), if any; process-global, so every AgentRuntime instance finds it */
export function runningHost(workspaceId: string, persona: Persona): { endpoint: AgentEndpoint; agent?: AgentId } | undefined {
  const host = hosts.get(hostKey(workspaceId, persona));
  return host ? { endpoint: host.endpoint, ...(host.agent ? { agent: host.agent } : {}) } : undefined;
}
export function forgetHost(workspaceId: string, persona: Persona, secret?: string): void {
  const key = hostKey(workspaceId, persona);
  if (!secret || hosts.get(key)?.secret === secret) hosts.delete(key);
}

const workspacePath = (workspaceId: string) => {
  try { return resolveWorkspaceId(workspaceId); }
  catch { throw new HostPortFailure(404, "workspace_not_found", "Workspace not found."); }
};
async function sessionRecord(workspaceId: string, sessionId: string): Promise<{ path: string; record: SessionRecord }> {
  const path = workspacePath(workspaceId);
  const record = (await readRecords(path)).find(item => item.id === sessionId);
  if (!record) throw new HostPortFailure(404, "session_not_found", "Session not found.");
  return { path, record };
}
const courseOf = (record: SessionRecord) => {
  if (!record.courseId) throw new HostPortFailure(422, "invalid_request", "This conversation teaches no course.");
  return record.courseId;
};

// Keep reports until Eve accepts them, including those saved while disconnected.
const sendingPractice = new Set<string>();
export async function deliverPractice(path: string, workspaceId: string, courseId: string) {
  const host = runningHost(workspaceId, "sensei");
  const key = workspaceId + "/" + courseId;
  if (!host || sendingPractice.has(key)) return;
  sendingPractice.add(key);
  try {
    const record = (await readRecords(path)).filter(item => item.persona === "sensei" && item.courseId === courseId &&
      !item.lessonId && !item.endedAt && !item.replacedBy && (!host.agent || item.agent === host.agent))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    if (!record || record.lifecycle?.beginPending || (record.lifecycle?.status ?? "idle") !== "idle") return;
    const run = sectionRun(path, courseId);
    if (!run?.course.practice) return;
    const coaching = run.course.practice.coaching;
    if (coaching && run.course.practice.notify === "review") await run.resolveReview();
    const alert = coaching && run.read().coachingAlert;
    const pending = coaching ? (alert && Date.now() - Date.parse(alert.at) < 300_000 ? [alert] : [])
      : run.history?.signals(true) ?? run.read().pendingPractice?.slice(0, 12);
    if (!pending?.length) return;
    const turn = alert?.reason === "map" ? "practice-map" : alert?.reason === "review" ? "practice-review"
      : coaching ? "practice-exception" : run.history ? "practice-changes" : "practice";
    await sendServerTurn(path, workspaceId, host.endpoint, record, {
      text: tagged(dojoTags.practice, senseiTurn(turn)) + "\n\n" + JSON.stringify(pending),
      idempotencyKey: `practice:${record.id}:${pending[0]!.id}`, turnPolicy: "queue",
    });
    await run.acknowledgePractice(new Set(pending.map(item => item.id)));
  } catch (error) {
    console.warn("Could not deliver practice to Sensei. Will retry on reconnect or the next attempt.", error);
  } finally { sendingPractice.delete(key); }
}

/** Sensei's course material: an interactive course's current lesson (without its references) and its DOJO.md. */
export async function interactiveContext(path: string, courseId: string): Promise<InteractiveContext> {
  const { references: _references, ...lesson } = getInteractiveLesson(path, courseId);
  const guidance = readDojoMd(path, courseId);
  const title = readCourseManifest(path, courseId).name ?? courseId;
  if (lesson.structure) {
    const { current, slide, lesson: unit, course, state } = lesson.structure;
    const active = slide ?? current;
    const introduction = state.view === "introduction";
    const challenge = introduction ? undefined : lesson.structure.challenge;
    const chapter = course.children.find(entry => entry.id === current.id || entry.children.some(child => child.id === unit?.id));
    const notes = introduction ? active.intro?.guidance ?? unit?.guidance : unit?.guidance;
    const source = notes ? readFileSync(resolve(dojoDir(path, courseId), notes), "utf8") : "";
    const location = [lesson.title, chapter?.title, unit?.title, slide?.title, introduction && active.intro?.title].filter(Boolean);
    const reviewable = course.children.flatMap(item => item.children).flatMap(entry => {
      if (!entry.challenges) return [];
      const completed = state.completed.includes(entry.id);
      const challenges = entry.challenges.filter(item => state.results?.[`${entry.id}/${item.id}`]);
      return completed || challenges.length ? [{ lessonId: entry.id, title: entry.title, completed, challenges }] : [];
    });
    const practice = challenge && course.practice && unit?.view?.name === course.practice.view ? course.practice : undefined;
    const settings = practice && Object.entries(practice.settings).map(([setting, choices]) => {
      const [scope, name] = setting.split(".");
      return { setting, choices, saved: lesson.structure?.preferences?.[scope === "course" ? "course" : "lesson"][name!] };
    });
    const coaching = practice?.coaching;
    const review = course.practice?.index ? await sectionRun(path, courseId)?.review(state) : undefined;
    const canAssign = practice?.template && !state.assignment?.resume && !state.offer && (state.profile?.combinations.length || review?.observations);
    const context = { sectionId: active.id, sectionKind: active.kind, view: state.view ?? "activity",
      lessonId: unit?.id, title: active.title, courseTitle: lesson.title, location,
      courseIntroduction: introductionMaterial(course.document),
      chapterIntroduction: chapter && introductionMaterial(chapter.document),
      lessonIntroduction: unit?.intro ? introductionMaterial(unit.document) : unit?.document,
      material: introduction ? introductionMaterial(active.document) : active.document, sensei: source,
      availableActions: [...(unit && !introduction ? state.grants[unit.id] ?? [] : []), ...(reviewable.length ? ["practice.recommend"] : []),
        ...(practice && !state.assignment?.resume ? ["practice.configure", "practice.restart"] : []),
        ...(review ? ["practice.find"] : []), ...(review?.observations && course.practice?.map ? ["practice.map"] : []), ...(coaching ? ["practice.watch"] : []), ...(canAssign ? ["practice.assign"] : []),
        ...(coaching && state.assignment ? ["practice.lock", "practice.remove"] : []),
        ...(coaching && (state.assignment && !state.assignment.resume && !state.offer ||
          practice?.authoring && (state.offer || state.assignment?.resume)) ? ["practice.update"] : [])],
      ...(practice?.authoring && { practiceSlots: practice.template?.challenges?.length }),
      ...(coaching && { coaching: { ...coaching, mode: coaching.encouragement ? "default" : "gain", ...state.watch },
        offerPending: Boolean(state.offer), assignment: state.assignment && { ...state.assignment, resume: undefined, active: !!state.assignment.resume } }),
      // Progress questions also come up between lessons. Actions still need an active challenge.
      ...((coaching || course.practice?.skill) && { practiceProfile: state.profile }),
      ...(review && { practiceReview: review }),
      ...(review?.observations && course.practice?.map && {
        mapChapters: course.children.map(({ id, title }) => ({ id, title })),
      }),
      ...(course.practice?.skill && { practiceSkill: readFileSync(resolve(dojoDir(path, courseId), course.practice.skill), "utf8") }),
      ...(practice && { practiceToken: practiceToken(state), settings, practicePatterns: practice.patterns,
        modifiers: lesson.structure?.modifiers }),
      ...(challenge && { challenge, challenges: unit?.challenges }),
      ...(reviewable.length ? { reviewable, revisits: state.revisits ?? [] } : {}),
      ...(course.practice?.notify === "review" ? {} : course.practice?.notify === "changes" ? { practiceChanges: sectionRun(path, courseId)?.history?.signals(false) }
        : state.attempts?.length ? { recentPractice: state.attempts } : {}),
      completed: state.completed, revision: state.revision };
    return { kind: "interactive", hash: createHash("sha256").update(JSON.stringify(context)).digest("hex"),
      course: { id: courseId, title: lesson.title }, guidance, lesson: context };
  }
  return { kind: "interactive", hash: createHash("sha256").update(JSON.stringify({ lesson, guidance })).digest("hex"), course: { id: courseId, title }, guidance, lesson };
}

const isKata = (path: string, courseId: string) => readCourseManifest(path, courseId).mode !== "interactive";
const lessonOf = (record: SessionRecord) => {
  if (!record.lessonId) throw new HostPortFailure(422, "invalid_request", "This conversation teaches no kata lesson.");
  return record.lessonId;
};

/** The "last sent" file marker (design, "Host port"), in memory per session: a restart (another secret), a model change (a raised
 *  revision) or an eviction (a cancelled or failed settle) resets it, so the next read sends the file again. */
type FileMarker = { sha256: string; secret: string; revision: number };
const markersKey = Symbol.for("dojofoo.host-port.file-markers");
const markers = ((globalThis as Record<symbol, unknown>)[markersKey] ??= new Map<string, FileMarker>()) as Map<string, FileMarker>;

export async function kataMaterial(path: string, courseId: string, lessonId: string): Promise<KataContext> {
  const lesson = await readLesson(path, courseId, lessonId);
  if (!lesson) throw new HostPortFailure(404, "lesson_not_found", "Lesson not found.");
  const context = dojoLessonContext(lesson);
  const guidance = readDojoMd(path, courseId) ?? "";
  const source = lessonSource(path, courseId, lessonId);
  return { kind: "kata", hash: createHash("sha256").update(JSON.stringify({ context, guidance, source })).digest("hex"),
    course: { id: courseId, title: lesson.course?.title ?? courseId }, guidance,
    lesson: { id: lessonId, source, fragmentIds: Object.keys(lesson.fragments) }, context };
}

/** Sensei's kata material: the lesson's context (file, latest check, evidence), DOJO.md, and its SENSEI.md with its fragment ids. */
async function kataContext(path: string, workspaceId: string, record: SessionRecord, options: { instructions: boolean }): Promise<KataContext> {
  const courseId = courseOf(record);
  const lessonId = lessonOf(record);
  const body = await kataMaterial(path, courseId, lessonId);
  const { context } = body;
  if (options.instructions) return body;
  const secret = hosts.get(hostKey(workspaceId, "sensei"))?.secret ?? "";
  const sha256 = createHash("sha256").update(context.learner.file.content).digest("hex");
  const marker = markers.get(record.id);
  const unchanged = marker?.sha256 === sha256 && marker.secret === secret && marker.revision === record.revision;
  markers.set(record.id, { sha256, secret, revision: record.revision });
  // Sensei read this check: its report is seen, and a held one need not be sent (D16)
  const observationId = latestObservationId(path, courseId, lessonId);
  if (observationId) await markSeen(path, workspaceId, record.id, { observationId });
  return unchanged ? { ...body, context: { ...context, learner: { ...context.learner, file: { ...context.learner.file, content: "" } } }, fileUnchanged: true } : body;
}

const read = <Input, Result>(handle: HostPortMethod<Input, Result>["handle"]): HostPortMethod<Input, Result> => ({ mutates: false, handle });
const mutate = <Input, Result>(handle: HostPortMethod<Input, Result>["handle"]): HostPortMethod<Input, Result> => ({ mutates: true, handle });

const outcomeOf = (value: unknown): TurnOutcome => value === "failed" || value === "cancelled" ? value : "completed";

/** The Replacement rule at a settle (D28, decision 18): under the page key's lock, so a browser asking at once gets the same one.
 *  A held report moves to the replacement and goes out once its begin settles. */
async function replaceAfterResumeFailure(path: string, workspaceId: string, host: Host, record: SessionRecord): Promise<void> {
  if (!host.openDefault || !record.courseId) return;
  const held = record.lifecycle?.heldReport;
  // Moved, not dropped: the old session's end must not drop it on the way
  if (held) await applyLifecycle(path, record.id, { type: "report-dropped" });
  const { session } = await host.openDefault({ course: record.courseId, ...(record.lessonId ? { lesson: record.lessonId } : {}), new: true, from: record.id });
  if (held) await applyLifecycle(path, session.id, { type: "report-held", observationId: held.observationId, text: held.text });
  const key = pageKeyOf(workspaceId, record);
  if (key) notifyPage(key, "session.replaced", { from: record.id, to: session.id });
}

/** Both personas report their turns; the guard verifies first (rule 2), a settled Sensei turn also keeps the learner's evidence,
 *  and the work that must follow the hook's answer (open risk 4) runs after the body is read. */
const lifecycleMethods = (persona: Persona): Record<string, HostPortMethod> => ({
  "turn.paused": mutate<{ turnId?: unknown }, { ok: true }>(async ({ workspaceId, sessionId, input }) => {
    const path = workspacePath(workspaceId);
    const turnId = String(input?.turnId ?? "");
    await verifyWindow(path, workspaceId, sessionId, { ...(turnId ? { turnId } : {}), at: "pause" });
    await applyLifecycle(path, sessionId, { type: "turn.paused", turnId });
    return { ok: true };
  }),
  "turn.settled": mutate<{ turnId?: unknown; outcome?: unknown }, unknown>(async ({ workspaceId, sessionId, input }) => {
    const path = workspacePath(workspaceId);
    const turnId = typeof input?.turnId === "string" && input.turnId ? input.turnId : undefined;
    const outcome = outcomeOf(input?.outcome);
    await verifyWindow(path, workspaceId, sessionId, turnId ? { turnId } : {});
    const before = (await readRecords(path)).find(item => item.id === sessionId);
    const record = await applyLifecycle(path, sessionId, { type: "turn.settled", outcome });
    // The hook evicted the native session, which no longer has the file
    if (outcome !== "completed") markers.delete(sessionId);
    const host = hosts.get(hostKey(workspaceId, persona));
    if (persona === "sensei" && record?.courseId && host) {
      try {
        const { events } = await new Client(host.endpoint).sessions.attach(sessionId).snapshot({ signal: AbortSignal.timeout(2_000) });
        await captureLearnerEvidence(path, record, events);
      } catch (error) {
        console.warn(`Could not keep the learner's evidence for ${sessionId}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    // A completed begin introduced the kata lesson
    const lesson = before && guardedLesson(path, before);
    if (lesson && before?.lifecycle?.beginPending && outcome === "completed" && before.lifecycle.status !== "interrupted") {
      markLessonIntroduced(path, lesson.courseId, lesson.lessonId);
    }
    if (persona !== "sensei" || !record || !host) return { ok: true };
    return hostPortAnswer({ ok: true }, async () => {
      if (record.lifecycle?.resumeFailedAt) await replaceAfterResumeFailure(path, workspaceId, host, record);
      await sendHeld(path, workspaceId, host.endpoint, sessionId);
      if (record.courseId && !record.lessonId) await deliverPractice(path, workspaceId, record.courseId);
    });
  }),
  "session.ended": mutate<unknown, { ok: true }>(async ({ workspaceId, sessionId }) => {
    const path = workspacePath(workspaceId);
    await dropHeld(path, workspaceId, sessionId);
    await applyLifecycle(path, sessionId, { type: "session.ended" });
    return { ok: true };
  }),
  "resume.failed": mutate<unknown, { ok: true }>(async ({ workspaceId, sessionId }) => {
    await applyLifecycle(workspacePath(workspaceId), sessionId, { type: "resume.failed" });
    return { ok: true };
  }),
  /** The lifecycle hook reports only a check report's consumption (D16: the check card drops its waiting label) */
  "delivery.consumed": mutate<{ deliveryId?: unknown }, { ok: true }>(async ({ workspaceId, sessionId, input }) => {
    if (typeof input?.deliveryId === "string" && input.deliveryId) await markSeen(workspacePath(workspaceId), workspaceId, sessionId, { deliveryId: input.deliveryId });
    return { ok: true };
  }),
});

export const hostPortHandlers: HostPortHandlers = {
  sensei: {
    session: read<unknown, SenseiSessionInfo>(async ({ workspaceId, sessionId }) => {
      const { path, record } = await sessionRecord(workspaceId, sessionId);
      const courseId = courseOf(record);
      return {
        courseId, ...(record.lessonId ? { lessonId: record.lessonId } : {}),
        mode: readCourseManifest(path, courseId).mode === "interactive" ? "interactive" : "katas",
        ...(sectionRun(path, courseId) ? { courseFormat: "mdx-course" as const } : {}),
        ...(record.model ? { model: record.model } : {}), ...(record.effort ? { effort: record.effort } : {}), revision: record.revision,
      };
    }),
    /** Before every model call, outside any memo (decision 6): a turn an agent switch interrupted, or another agent's session, never runs */
    "turn.check": read<{ turnId?: unknown }, { ok: true }>(async ({ workspaceId, sessionId, input }) => {
      const { record } = await sessionRecord(workspaceId, sessionId);
      const turnId = typeof input?.turnId === "string" ? input.turnId : undefined;
      const host = hosts.get(hostKey(workspaceId, "sensei"));
      const lifecycle = record.lifecycle;
      if (lifecycle?.status === "interrupted" || (turnId && lifecycle?.interruptedTurnId === turnId) || (host?.agent && record.agent !== host.agent)) {
        throw new HostPortFailure(409, "turn_interrupted", "This turn was interrupted by an agent switch.");
      }
      return { ok: true };
    }),
    context: read<{ instructions?: unknown }, SenseiContext>(async ({ workspaceId, sessionId, input }) => {
      const { path, record } = await sessionRecord(workspaceId, sessionId);
      const courseId = courseOf(record);
      return isKata(path, courseId) ? kataContext(path, workspaceId, record, { instructions: input?.instructions === true }) : interactiveContext(path, courseId);
    }),
    "course.action": mutate<{ action?: unknown; sectionId?: unknown; chapterId?: unknown; lessonId?: unknown; challengeId?: unknown; reason?: unknown;
        practiceToken?: unknown; setting?: unknown; value?: unknown; skills?: unknown; pattern?: unknown; example?: unknown; challenges?: unknown }, unknown>(async ({ workspaceId, sessionId, input }) => {
      const { path, record } = await sessionRecord(workspaceId, sessionId);
      const courseId = courseOf(record);
      const run = sectionRun(path, courseId);
      if (!run || input.sectionId !== run.read().current) throw new HostPortFailure(409, "section_changed", "The current course section changed. Read dojo_context again.");
      if (input.action === "practice.map") {
        const chapter = input.chapterId;
        if (chapter !== undefined && (typeof chapter !== "string" || !run.course.children.some(item => item.id === chapter))) {
          throw new HostPortFailure(422, "invalid_request", "Choose a chapter from mapChapters.");
        }
        const map = await run.practiceMap(chapter);
        if (!map) throw new HostPortFailure(422, "invalid_request", "This course has no measured map yet.");
        return { displayed: notifyPage({ workspaceId, courseId }, "practice.map", { sessionId, map }),
          chapter: map.chapter, context: map.context,
          regions: map.regions.map(({ target, count, misses, medianMs, comparison }) => ({ target, count, misses, medianMs, comparison })) };
      }
      if (input.action === "practice.find") {
        try { return await run.findPractice(run.read(), input.skills); }
        catch (error) { throw new HostPortFailure(422, "invalid_request", (error as Error).message); }
      }
      if (input.action === "practice.watch" || input.action === "practice.assign" || input.action === "practice.update" ||
          input.action === "practice.lock" || input.action === "practice.remove") {
        if (typeof input.practiceToken !== "string") throw new HostPortFailure(422, "invalid_request", "Read the current practice token.");
        try {
          const state = await run.coach({ action: input.action, sectionId: input.sectionId, token: input.practiceToken,
            setting: input.setting, value: input.value, skills: input.skills, reason: input.reason, pattern: input.pattern, example: input.example, challenges: input.challenges });
          notifyPage({ workspaceId, courseId }, "course.updated", { sectionId: state.current });
          return { confirmed: true, watch: state.watch, awaitingLearner: Boolean(state.offer), locked: state.assignment?.locked };
        } catch (error) { throw new HostPortFailure(409, "course_action_rejected", error instanceof Error ? error.message : String(error)); }
      }
      if (input.action === "practice.configure" || input.action === "practice.restart") {
        const { sectionId, reason, lessonId, challengeId, practiceToken: token, setting, value } = input;
        if (typeof sectionId !== "string" || typeof token !== "string" || typeof reason !== "string" ||
            (lessonId !== undefined && typeof lessonId !== "string") || (challengeId !== undefined && typeof challengeId !== "string") ||
            (setting !== undefined && typeof setting !== "string") ||
            (input.action === "practice.configure" ? !setting : setting !== undefined || value !== undefined)) {
          throw new HostPortFailure(422, "invalid_request", "Provide a current practice token, a reason and valid action parameters.");
        }
        try {
          const state = await run.controlPractice({ sectionId, token, reason, lessonId, challengeId, setting, value });
          notifyPage({ workspaceId, courseId }, "course.updated", { sectionId: state.current });
          return { confirmed: true, sectionId: state.current, challengeId: state.challengeId, setting, value };
        } catch (error) { throw new HostPortFailure(409, "course_action_rejected", error instanceof Error ? error.message : String(error)); }
      }
      if (input.action === "practice.recommend") {
        if (typeof input.lessonId !== "string" || typeof input.reason !== "string" ||
            (input.challengeId !== undefined && typeof input.challengeId !== "string")) {
          throw new HostPortFailure(422, "invalid_request", "Provide a lesson, optional challenge and a short reason.");
        }
        try {
          const state = await run.recommend(input.sectionId, input.lessonId, input.reason, input.challengeId);
          notifyPage({ workspaceId, courseId }, "course.updated", { sectionId: state.current });
          return { confirmed: true, revisits: state.revisits };
        } catch (error) { throw new HostPortFailure(409, "course_action_rejected", error instanceof Error ? error.message : String(error)); }
      }
      if (input.action !== "slide.finish" && input.action !== "lesson.finish") throw new HostPortFailure(422, "invalid_action", "Unsupported course action.");
      try {
        const state = await run.request(input.action, "agent");
        if (state.pendingReview) void deliverPractice(path, workspaceId, courseId);
        notifyPage({ workspaceId, courseId }, "course.updated", { sectionId: state.current });
        return { confirmed: true, sectionId: state.current, completed: state.completed };
      } catch (error) { throw new HostPortFailure(409, "course_action_rejected", error instanceof Error ? error.message : String(error)); }
    }),
    /** `dojo_lesson_verify`: the record's lesson's checks, never the CLI's current course (D30) */
    check: mutate<unknown, LessonCheck>(async ({ workspaceId, sessionId }) => {
      const { path, record } = await sessionRecord(workspaceId, sessionId);
      const { observation } = await runLessonCheck({ path, workspaceId }, courseOf(record), lessonOf(record));
      return { observationId: observation.id, report: observation.report };
    }),
    /** `dojo_learner_observe`: sources from Eve's evidence store, kept in web.json's learnerObservations (decision 12) */
    observe: mutate<unknown, { observation: unknown }>(async ({ workspaceId, sessionId, input }) => {
      const { path, record } = await sessionRecord(workspaceId, sessionId);
      const courseId = courseOf(record);
      try { return { observation: saveObservation(path, courseId, input, await courseEvidence(path, courseId)) }; }
      catch (error) { throw new HostPortFailure(422, "invalid_request", error instanceof Error ? error.message : String(error)); }
    }),
    /** `dojo_ui_show`: only the lesson's own authored fragments */
    show: read<{ fragmentId?: unknown }, { fragmentId: string }>(async ({ workspaceId, sessionId, input }) => {
      const { path, record } = await sessionRecord(workspaceId, sessionId);
      const lesson = await readLesson(path, courseOf(record), lessonOf(record));
      if (!lesson) throw new HostPortFailure(404, "lesson_not_found", "Lesson not found.");
      try { return dojoLessonFragment(lesson, String(input?.fragmentId ?? "")); }
      catch (error) { throw new HostPortFailure(422, "invalid_request", error instanceof Error ? error.message : String(error)); }
    }),
    /** `dojo_lesson_complete`'s Move on: 409 lesson_incomplete unless the lesson's checks pass or it is completed (decision 20) */
    navigate: mutate<unknown, LessonNavigation>(async ({ workspaceId, sessionId }) => {
      const { path, record } = await sessionRecord(workspaceId, sessionId);
      const courseId = courseOf(record);
      const lessonId = lessonOf(record);
      const next = await advanceLesson(path, courseId, lessonId);
      for (const other of (await readRecords(path)).filter(item => item.courseId === courseId && item.lessonId === lessonId)) await dropHeld(path, workspaceId, other.id);
      const navigation = { courseId, lessonId: next.kata };
      notifyPage({ workspaceId, courseId, lessonId }, "lesson.navigated", navigation);
      return navigation;
    }),
    ...lifecycleMethods("sensei"),
  },
  kyoshi: {
    /** The conversation's model and effort, as Sensei's `session` gives them (D26) */
    session: read<unknown, SessionModelInfo>(async ({ workspaceId, sessionId }) => {
      const { record } = await sessionRecord(workspaceId, sessionId);
      return { ...(record.model ? { model: record.model } : {}), ...(record.effort ? { effort: record.effort } : {}), revision: record.revision };
    }),
    /** Kyoshi's evaluate tool (D22): the UI server's evaluation of this draft, keyed by the tool call (`<session>:<callId>`) */
    "evaluation.start": mutate<{ lessonIds?: unknown }, { trialId: string }>(async ({ workspaceId, idempotencyKey, input }) => {
      if (!courseEvalsEnabled) throw new HostPortFailure(403, "invalid_request", "Course evaluations are disabled.");
      const lessonIds = input?.lessonIds;
      if (!Array.isArray(lessonIds) || !lessonIds.length || lessonIds.some(id => typeof id !== "string" || !id)) {
        throw new HostPortFailure(422, "invalid_request", "Name the lessons to evaluate.");
      }
      return evaluations.start({ root: workspacePath(workspaceId), lessonIds: lessonIds as string[], callId: idempotencyKey });
    }),
    "evaluation.status": read<{ trialId?: unknown }, EvaluationTrialStatus>(({ input }) => {
      const trial = typeof input?.trialId === "string" ? evaluations.status(input.trialId) : undefined;
      if (!trial) throw new HostPortFailure(404, "trial_not_found", "No such evaluation.");
      return trial;
    }),
    /** The tool was aborted: the trial's signal aborts, which cancels its open turn and stops its host */
    "evaluation.cancel": mutate<{ trialId?: unknown }, { ok: true }>(({ input }) => {
      if (typeof input?.trialId !== "string" || !evaluations.cancel(input.trialId)) throw new HostPortFailure(404, "trial_not_found", "No such evaluation.");
      return { ok: true };
    }),
    ...lifecycleMethods("kyoshi"),
  },
};

/** `POST /api/host-port/{workspaceId}/{persona}/{method}`, authenticated by the running host's per-start secret. */
export const hostPortServer = createHostPortServer({
  secret: (workspaceId, persona) => hosts.get(hostKey(workspaceId, persona))?.secret,
  handlers: hostPortHandlers,
});
