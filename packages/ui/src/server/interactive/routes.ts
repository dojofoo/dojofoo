import { activityDocument } from "../../lib/activity-document";
import { courseEvalsEnabled } from "../../lib/course-evals";
import { Hono } from "hono";
import type { Context } from "hono";
import { existsSync, openAsBlob, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, extname, relative, resolve } from "node:path";
import { dojoDir, readDojoRc } from "@dojofoo/config";
import { observeWorkspacePath } from "@dojofoo/config/local-state";
import { resolveRequestWorkspace, resolveWorkspaceId } from "../control/workspace";
import { answerInteractiveQuestion, completeSlideChapter, getInteractiveLesson, selectInteractiveMaterial } from "./service";
import { exportRecordedSlideTrial, readSlideTrial, recordSlideResume, startSlideTrial, withSlideRecording } from "./review";
import { courseTelemetryEnabled, exportCourseRun } from "./telemetry";
import { requestOrigin } from "../request-origin";
import { deliverPractice } from "../host-port";
import { sectionRun } from "./section-service";
import { checkEditorSection, readEditorSection, saveEditorSection } from "./section-editor";
import { prepareCourseSnapshot } from "./prepared-material";

const root = (c: Context) => c.req.param("workspaceId")
  ? resolveWorkspaceId(c.req.param("workspaceId")!) : resolveRequestWorkspace(c.req.raw);
const course = (c: Context) => c.req.param("courseId") ?? c.req.query("course");
const target = (c: Context) => getInteractiveLesson(root(c), course(c)).dojo;
const preparedSnapshot = (c: Context) => prepareCourseSnapshot(getInteractiveLesson(root(c), course(c)), observeWorkspacePath(root(c)));

export const interactiveRoutes = new Hono()
  .use("*", async (c, next) => {
    if (c.req.method === "POST" || c.req.method === "PUT") {
      const origin = c.req.header("Origin");
      if (c.req.header("Sec-Fetch-Site") === "cross-site" || origin && origin !== requestOrigin(c.req.raw)) {
        return c.json({ error: "Same-origin requests only." }, 403);
      }
    }
    await next();
  })
  // An isolated document for hosts whose CSP cannot be inherited by srcdoc.
  .get("/activity", c => {
    c.header("Content-Security-Policy", "sandbox allow-scripts");
    c.header("Cache-Control", "no-store");
    return c.html(activityDocument());
  })
  .get("/", async (c) => {
    return c.json(await preparedSnapshot(c));
  })
  .get("/practice-map", async c => {
    const run = sectionRun(root(c), course(c));
    return c.json(await run?.practiceMap() ?? null);
  })
  .put("/sections/:sectionId", async c => {
    try {
      const run = sectionRun(root(c), course(c));
      if (!run) return c.json({ error: "This course does not use section navigation." }, 409);
      const body = await c.req.json<{ view?: unknown; challengeId?: unknown }>().catch(() => ({} as { view?: unknown; challengeId?: unknown }));
      if (body.view !== undefined && body.view !== "activity" && body.view !== "introduction") return c.json({ error: "Invalid section view." }, 422);
      if (body.challengeId !== undefined && typeof body.challengeId !== "string") return c.json({ error: "Invalid challenge." }, 422);
      await run.select(c.req.param("sectionId"), body.view, body.challengeId);
      return c.json(await preparedSnapshot(c));
    } catch (error) { return c.json({ error: error instanceof Error ? error.message : String(error) }, 409); }
  })
  .put("/settings", async c => {
    try {
      const run = sectionRun(root(c), course(c));
      if (!run) return c.json({ error: "No active course." }, 409);
      await run.setSettings(await c.req.json());
      return c.json(await preparedSnapshot(c));
    } catch (error) { return c.json({ error: error instanceof Error ? error.message : String(error) }, 409); }
  })
  .put("/modifiers/:modifierId", async c => {
    try {
      const run = sectionRun(root(c), course(c));
      if (!run) return c.json({ error: "No active course." }, 409);
      const body = await c.req.json();
      await run.setSettings({ ...body, values: { [`modifier.${c.req.param("modifierId")}`]: body.active } });
      return c.json(await preparedSnapshot(c));
    } catch (error) { return c.json({ error: error instanceof Error ? error.message : String(error) }, 409); }
  })
  .post("/activation", async c => {
    try {
      const run = sectionRun(root(c), course(c));
      if (!run) return c.json({ error: "This course does not use section activation." }, 409);
      const snapshot = getInteractiveLesson(root(c), course(c));
      await run.activate(snapshot.structure?.slide?.id ?? run.read().current);
      return c.json(await preparedSnapshot(c));
    } catch (error) { return c.json({ error: error instanceof Error ? error.message : String(error) }, 409); }
  })
  .post("/actions", async c => {
    const body = await c.req.json<{ action?: unknown; lessonId?: unknown }>();
    if (body.action !== "slide.finish" && body.action !== "lesson.finish") return c.json({ error: "Unsupported course action." }, 422);
    if (body.lessonId !== undefined && typeof body.lessonId !== "string") return c.json({ error: "Invalid lesson identity." }, 422);
    try {
      const run = sectionRun(root(c), course(c));
      if (!run) return c.json({ error: "This course does not use section actions." }, 409);
      const state = await run.request(body.action, "learner", body.lessonId);
      if (state.coachingAlert || state.pendingReview) {
        const path = root(c);
        void deliverPractice(path, c.req.param("workspaceId") ?? observeWorkspacePath(path), course(c) ?? state.course);
      }
      return c.json(await preparedSnapshot(c));
    } catch (error) { return c.json({ error: error instanceof Error ? error.message : String(error) }, 409); }
  })
  .post("/practice-offers/:id", async c => {
    const body = await c.req.json<{ accept?: unknown; alternate?: boolean }>();
    if (typeof body.accept !== "boolean") return c.json({ error: "Choose whether to practise." }, 422);
    try {
      const run = sectionRun(root(c), course(c));
      if (!run) throw new Error("Course unavailable.");
      await run.answerOffer(c.req.param("id"), body.accept, body.alternate === true);
      return c.json(await preparedSnapshot(c));
    } catch (error) { return c.json({ error: error instanceof Error ? error.message : String(error) }, 409); }
  })
  .post("/notifications/:notificationId/dismiss", async c => {
    const run = sectionRun(root(c), course(c));
    if (!run) return c.json({ error: "Course not found." }, 404);
    await run.dismiss(c.req.param("notificationId"));
    return c.json(await preparedSnapshot(c));
  })
  .put("/preferences", async c => {
    const run = sectionRun(root(c), course(c));
    if (!run) return c.json({ error: "This course does not use lesson views." }, 409);
    try {
      await run.savePreferences(await c.req.json());
      return c.json({ saved: true });
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : String(error) }, 409);
    }
  })
  .post("/observations", async c => {
    const path = root(c);
    const run = sectionRun(path, course(c));
    if (!run?.history) return c.json({ error: "This course does not track practice changes." }, 409);
    try {
      const input = await c.req.json();
      const count = input?.values?.restart
        ? (await run.recordRestart(input)).coachingAlert?.reason === "repeated_restarts"
        : run.observe(input);
      if (count) void deliverPractice(path, c.req.param("workspaceId") ?? observeWorkspacePath(path), course(c) ?? run.course.id);
      return c.json({ saved: true });
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : String(error) }, 409);
    }
  })
  .post("/attempts", async c => {
    const run = sectionRun(root(c), course(c));
    if (!run) return c.json({ error: "This course does not use lesson views." }, 409);
    try {
      const input = await c.req.json();
      const state = await run.recordAttempt(input);
      if (state.pendingPractice?.length || state.coachingAlert?.stall || state.coachingAlert?.reason) {
        const path = root(c);
        void deliverPractice(path, c.req.param("workspaceId") ?? observeWorkspacePath(path), course(c) ?? state.course);
      }
      const attempt = state.attempts?.at(-1);
      const baselines = attempt && run.history?.baselines(attempt, input.evidence);
      const personalBest = state.profile?.id === attempt?.id ? state.profile?.personalBest : undefined;
      return c.json({ results: state.results, revisits: state.revisits, assignment: state.assignment, baselines, personalBest });
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : String(error) }, 409);
    }
  })
  .get("/editor", c => c.json(readEditorSection(root(c), target(c))))
  .put("/editor", async c => {
    const body = await c.req.json<{ code?: unknown }>();
    if (typeof body.code !== "string") return c.json({ error: "Editor content must be text." }, 422);
    try { await saveEditorSection(root(c), target(c), body.code); return c.json(readEditorSection(root(c), target(c))); }
    catch (error) { return c.json({ error: error instanceof Error ? error.message : String(error) }, 409); }
  })
  .post("/editor/check", async c => {
    try { return c.json(await checkEditorSection(root(c), target(c))); }
    catch (error) { return c.json({ error: error instanceof Error ? error.message : String(error) }, 409); }
  })
  .use("/review/*", async (c, next) => courseEvalsEnabled ? next() : c.notFound())
  .get("/review", c => c.json(readSlideTrial(root(c), target(c))))
  .get("/review/export", c => c.json({ enabled: courseTelemetryEnabled() }))
  .post("/review/export", async c => {
    const origin = c.req.header("Origin");
    if (origin && origin !== requestOrigin(c.req.raw)) return c.json({ error: "Same-origin requests only." }, 403);
    const section = sectionRun(root(c), course(c));
    if (section) {
      if (!courseTelemetryEnabled()) return c.json({ status: "disabled" });
      const fingerprint = section.exportFingerprint();
      const saved = section.read().exported;
      if (saved?.fingerprint === fingerprint) return c.json({ status: "exported", traceId: saved.traceId, url: saved.url });
      try {
        const result = await exportCourseRun(section.read());
        if (result.status === "exported") await section.rememberExport(fingerprint, result);
        return c.json(result);
      } catch { return c.json({ error: "The export failed. Recorded local evidence is unchanged." }, 502); }
    }
    const trial = readSlideTrial(root(c), target(c));
    if (!trial) return c.json({ error: "Record a trial before exporting it." }, 409);
    try { return c.json(await exportRecordedSlideTrial(root(c), target(c))); }
    catch { return c.json({ error: "The export could not be verified. Your local evidence is still available." }, 502); }
  })
  .post("/review", c => c.json(startSlideTrial(root(c), target(c))))
  .post("/review/resume", c => {
    const snapshot = getInteractiveLesson(root(c), course(c));
    recordSlideResume(root(c), snapshot.dojo, snapshot);
    return c.json({ recorded: Boolean(readSlideTrial(root(c), snapshot.dojo)) });
  })
  .post("/chapters/:chapterId/completion", c => {
    try { return c.json(withSlideRecording(root(c), target(c), "finish", () => completeSlideChapter(root(c), c.req.param("chapterId"), course(c)))); }
    catch (cause) { return c.json({ error: cause instanceof Error ? cause.message : String(cause) }, 409); }
  })
  .put("/material", async c => {
    const body = await c.req.json<{ lessonId?: string; slideId?: string }>();
    if ((!body.lessonId && !body.slideId) || Object.keys(body).some(key => key !== "lessonId" && key !== "slideId")
      || body.lessonId !== undefined && typeof body.lessonId !== "string" || body.slideId !== undefined && typeof body.slideId !== "string") {
      return c.json({ error: "Choose a lesson or slide." }, 422);
    }
    try { return c.json(withSlideRecording(root(c), target(c), "navigate", () => selectInteractiveMaterial(root(c), body, course(c)))); }
    catch (cause) { return c.json({ error: cause instanceof Error ? cause.message : String(cause) }, 409); }
  })
  .post("/answer", async (c) => {
    const body = await c.req.json<{ answer?: string }>();
    if (typeof body.answer !== "string" || !body.answer.trim()) return c.json({ error: "An answer is required." }, 400);
    return c.json(answerInteractiveQuestion(root(c), body.answer, course(c)));
  })
  .get("/asset", async (c) => {
    const workspaceId = c.req.query("workspace");
    const projectRoot = c.req.param("workspaceId") ? root(c) : workspaceId ? resolveWorkspaceId(workspaceId) : root(c);
    const requested = c.req.query("path");
    if (!requested) return c.json({ error: "An asset path is required." }, 400);
    const rc = readDojoRc(projectRoot);
    const courseRoot = realpathSync(dojoDir(projectRoot, course(c) ?? rc.currentDojo));
    const unresolved = resolve(courseRoot, requested);
    if (!existsSync(unresolved)) return c.json({ error: "Asset not found." }, 404);
    const path = realpathSync(unresolved);
    const relativePath = relative(courseRoot, path);
    const assetStat = statSync(path);
    if (relativePath.startsWith("..") || relativePath === "" || !assetStat.isFile() || assetStat.size > 100 * 1024 * 1024) {
      return c.json({ error: "Asset is outside the active dojo or too large." }, 403);
    }
    const headers: Record<string, string> = {
        "content-type": contentType(extname(path)),
        "cache-control": "private, max-age=3600",
        "x-content-type-options": "nosniff",
    };
    if (c.req.query("download") === "1") headers["content-disposition"] = `attachment; filename="${basename(path).replaceAll('"', "")}"`;
    if (extname(path).toLocaleLowerCase() === ".html") {
      headers["cache-control"] = "private, no-cache";
      headers["content-security-policy"] = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src 'none'; connect-src 'none'";
    }
    if (headers["content-type"]?.startsWith("video/")) {
      const video = await openAsBlob(path);
      headers["accept-ranges"] = "bytes";
      const range = /^bytes=(\d*)-(\d*)$/i.exec(c.req.header("range") ?? "");
      if (range && (range[1] || range[2])) {
        const start = range[1] ? Number(range[1]) : Math.max(0, video.size - Number(range[2]));
        const end = range[1] && range[2] ? Math.min(Number(range[2]), video.size - 1) : video.size - 1;
        if (start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${video.size}` } });
        headers["content-range"] = `bytes ${start}-${end}/${video.size}`;
        return new Response(video.slice(start, end + 1), { status: 206, headers });
      }
      return new Response(video, { headers });
    }
    return new Response(readFileSync(path), {
      headers,
    });
  });

function contentType(extension: string): string {
  return ({
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".pdf": "application/pdf",
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".js": "text/javascript",
    ".css": "text/css",
    ".html": "text/html; charset=utf-8",
  } as Record<string, string>)[extension.toLocaleLowerCase()] ?? "application/octet-stream";
}
