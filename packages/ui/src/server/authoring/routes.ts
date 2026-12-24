import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { Hono } from "hono";
import {
  createAuthoringLesson,
  createAuthoringChapter,
  renameAuthoringChapter,
  createLessonTrial,
  authoringEvalReadiness,
  renameAuthoringCourse,
  updateAuthoringAppearance,
  renameAuthoringLesson,
  readAuthoringDraft,
} from "@dojofoo/agents/service";
import { readAuthoringFile, saveAuthoringFile } from "@dojofoo/agents/files";
import { readEvaluationSettings, writeEvaluationSettings } from "@dojofoo/agents/evaluation/settings";
import { lessonMaterial, lessonScopeHash, materialHash, readMaterial } from "@dojofoo/agents/evaluation/material";
import { materialRubricVersion, teachingRubricVersion } from "@dojofoo/agents/evaluation/prompts";
import type { EvaluationReceipt, EvaluationReport } from "@dojofoo/agents/evaluation/run";
import { panelPassed, requireJudgeResults } from "@dojofoo/agents/evaluation/judges";
import { remainingAttempts } from "../evaluation/allowance";
import type { EvaluationFailureCode } from "@dojofoo/protocol";
import { readAgentModel, resolveAgent } from "@dojofoo/config/runtime";

export type AuthoringEvalReport = EvaluationReport;

/** The UI server's evaluation of a draft's lessons; it throws EvaluationRefused or MaterialFailure before any attempt is spent. */
export type AuthoringEvaluate = (input: { root: string; lessonIds: string[]; callId: string; signal: AbortSignal }) => Promise<EvaluationReceipt>;

export type AuthoringRouteDependencies = {
  evaluate: AuthoringEvaluate;
  teachingPolicy(mode: string): string;
  resolveWorkspace(request: Request): string;
};

export function createAuthoringRoutes(dependencies: AuthoringRouteDependencies) {
  return new Hono()
  .onError((error, c) => c.json({ error: errorMessage(error) }, 500))
  .get("/draft", (c) => c.json(readAuthoringDraft(dependencies.resolveWorkspace(c.req.raw))))
  .get("/evaluation-settings", async c => c.json(await readEvaluationSettings(dependencies.resolveWorkspace(c.req.raw))))
  .put("/evaluation-settings", async c => {
    try { return c.json(await writeEvaluationSettings(dependencies.resolveWorkspace(c.req.raw), await c.req.json())); }
    catch (error) { return c.json({ error: errorMessage(error) }, 422); }
  })
  .post("/chapters", async c => {
    try {
      const input = await c.req.json<{ title?: unknown }>();
      if (input.title !== undefined && (typeof input.title !== "string" || !input.title.trim())) return c.json({ error: "Chapter title is required" }, 422);
      const root = dependencies.resolveWorkspace(c.req.raw);
      const chapterId = createAuthoringChapter(root, typeof input.title === "string" ? input.title : "New chapter");
      return c.json({ chapterId, workspace: readAuthoringDraft(root) }, 201);
    } catch (cause) { return c.json({ error: errorMessage(cause) }, 422); }
  })
  .patch("/chapters/:chapterId", async c => {
    try {
      const input = await c.req.json<{ title?: unknown }>();
      if (typeof input.title !== "string" || !input.title.trim()) return c.json({ error: "Chapter title is required" }, 422);
      const root = dependencies.resolveWorkspace(c.req.raw);
      renameAuthoringChapter(root, c.req.param("chapterId"), input.title);
      return c.json(readAuthoringDraft(root));
    } catch (cause) { return c.json({ error: errorMessage(cause) }, 422); }
  })
  .post("/lessons", async (c) => {
    try {
      const input: { title?: unknown; chapterId?: string } = await c.req
        .json<{ title?: unknown; chapterId?: string }>()
        .catch(() => ({}));
      const root = dependencies.resolveWorkspace(c.req.raw);
      const lessonId = createAuthoringLesson(
        root,
        typeof input.title === "string" ? input.title : "Untitled lesson",
        input.chapterId,
      );
      return c.json({ lessonId, workspace: readAuthoringDraft(root) }, 201);
    } catch (cause) {
      return c.json({ error: errorMessage(cause) }, 422);
    }
  })
  .patch("/course", async (c) => {
    try {
      const input = await c.req.json<{ title?: unknown; appearance?: unknown }>();
      if ((input.title !== undefined && (typeof input.title !== "string" || !input.title.trim())) || (input.appearance === undefined && input.title === undefined)) {
        return c.json({ error: "Course title is required" }, 422);
      }
      const root = dependencies.resolveWorkspace(c.req.raw);
      if (input.appearance !== undefined) updateAuthoringAppearance(root, input.appearance);
      if (typeof input.title === "string") renameAuthoringCourse(root, input.title);
      return c.json(readAuthoringDraft(root));
    } catch (cause) {
      return c.json({ error: errorMessage(cause) }, 422);
    }
  })
  .patch("/lessons/:lessonId", async (c) => {
    try {
      const input = await c.req.json<{ title?: unknown }>();
      if (typeof input.title !== "string" || !input.title.trim()) {
        return c.json({ error: "Lesson title is required" }, 422);
      }
      const root = dependencies.resolveWorkspace(c.req.raw);
      renameAuthoringLesson(root, c.req.param("lessonId"), input.title);
      return c.json(readAuthoringDraft(root));
    } catch (cause) {
      return c.json({ error: errorMessage(cause) }, 422);
    }
  })
  .get("/files/:path{.+}", async (c) => {
    try {
      return c.json(await readAuthoringFile(
        dependencies.resolveWorkspace(c.req.raw),
        c.req.param("path")
      ));
    } catch (cause) {
      return c.json({ error: errorMessage(cause) }, 422);
    }
  })
  .put("/files/:path{.+}", async (c) => {
    try {
      const input = await c.req.json<{ content?: unknown }>();
      if (typeof input.content !== "string") {
        return c.json({ error: "File content is required" }, 422);
      }
      const root = dependencies.resolveWorkspace(c.req.raw);
      await saveAuthoringFile(root, c.req.param("path"), input.content);
      return c.json(readAuthoringDraft(root));
    } catch (cause) {
      return c.json({ error: errorMessage(cause) }, 422);
    }
  })
  .post("/lessons/:lessonId/trials", (c) => {
    const root = dependencies.resolveWorkspace(c.req.raw);
    const agent = resolveAgent(root);
    return c.json(createLessonTrial(root, c.req.param("lessonId"), { agent, model: readAgentModel(root, agent) }), 201);
  })
  .get("/report", async (c) => {
    const root = dependencies.resolveWorkspace(c.req.raw);
    const id = c.req.query("lessonId");
    const { latest } = await reportIndex(root, dependencies.teachingPolicy);
    return c.json({ root, report: await latest(id) });
  })
  .get("/reports", async (c) => {
    const root = dependencies.resolveWorkspace(c.req.raw);
    const draft = readAuthoringDraft(root);
    const { latest, history } = await reportIndex(root, dependencies.teachingPolicy, draft.style);
    const ready = draft.courseChecks.every(check => check.ready);
    const entries = await Promise.all(draft.lessons.map(async lesson => {
      const report = await latest(lesson.id);
      const status = report?.status ?? (ready && lesson.checks.every(check => check.ready) ? "ready" : "draft");
      const remaining = await remainingAttempts(root, [lesson.id]);
      return { id: lesson.id, status, report, remaining, history: history(lesson.id) };
    }));
    const agent = resolveAgent(root);
    return c.json({
      root, agent, model: readAgentModel(root, agent), enabled: (await readEvaluationSettings(root))?.enabled ?? false,
      statuses: Object.fromEntries(entries.map(entry => [entry.id, entry.status])),
      lessons: Object.fromEntries(entries.map(entry => [entry.id, entry])),
    });
  })
  .post("/evals", async (c) => {
    const root = dependencies.resolveWorkspace(c.req.raw);
    const input = await c.req.json<{ lessonIds?: unknown; callId?: unknown }>();
    if (!Array.isArray(input.lessonIds) || !input.lessonIds.length || input.lessonIds.length > 2 || !input.lessonIds.every(id => typeof id === "string" && id.trim()) || typeof input.callId !== "string" || !input.callId.trim()) {
      return c.json({ error: "Select one lesson or two lessons for continuity and supply a callId" }, 422);
    }
    const lessonIds: string[] = input.lessonIds;
    const missing = authoringEvalReadiness(root).filter(({ id, ready }) => !ready && (!id.includes(":") || lessonIds.some(lesson => id.startsWith(`${lesson}:`))));
    if (missing.length > 0) {
      return c.json({
        error: "The draft is not ready to evaluate.",
        missing,
      }, 409);
    }
    let result;
    try {
      result = await dependencies.evaluate({ root, lessonIds, callId: input.callId, signal: c.req.raw.signal });
    } catch (error) {
      const code = refusalCode(error);
      if (code) return c.json({ error: errorMessage(error), code }, 409);
      throw error;
    }
    return c.json({ root, ...result });
  });
}

/** A refused evaluation's code. By name: the UI server loads the evaluation outside its module graph, so its classes are not this
 *  module's (step-7 plan, decision 46). */
function refusalCode(error: unknown): EvaluationFailureCode | undefined {
  if (!(error instanceof Error)) return undefined;
  if (error.name === "EvaluationRefused") return (error as Error & { code: EvaluationFailureCode }).code;
  return error.name === "MaterialFailure" ? "preflight_failed" : undefined;
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

const orphanedAfterMs = 40 * 60_000;

/** Read each report once. Only the last lesson was taught, even on a continuity run. */
async function reportIndex(target: string, teachingPolicy: (mode: string) => string, mode?: string) {
  const directory = resolve(target, ".dojo", "evaluations");
  const entries = await readdir(directory, { withFileTypes: true }).catch(error => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const reports: EvaluationReport[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith("run-")) continue;
    try {
      const report = JSON.parse(await readFile(resolve(directory, entry.name, "report.json"), "utf8"));
      if (report?.version === 1 && typeof report.startedAt === "string") reports.push(report);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT" && !(error instanceof SyntaxError)) throw error;
    }
  }
  reports.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const byLesson = new Map<string, EvaluationReport[]>();
  for (const report of reports) {
    const id = Array.isArray(report.lessonIds) && report.lessonIds.at(-1);
    if (!id) continue;
    const runs = byLesson.get(id) ?? [];
    runs.push(report);
    byLesson.set(id, runs);
  }
  let files: ReturnType<typeof readMaterial> | undefined;
  let policyHash: string | undefined;
  const policy = () => policyHash ??= createHash("sha256").update(teachingPolicy(mode ?? readAuthoringDraft(target).style)).digest("hex");
  return {
    latest(id?: string) {
      const report = id ? byLesson.get(id)?.[0] : reports[0];
      return report ? currentReport(report, policy, () => files ??= readMaterial(target)) : null;
    },
    // Compare material criteria on single-lesson reviews only. Earlier revisions are history, never current coverage.
    history(id: string) {
      return (byLesson.get(id) ?? []).flatMap(report => {
        if (report.lessonIds.length !== 1 || !report.completedAt || !report.material || report.rubrics?.material !== materialRubricVersion) return [];
        try {
          const [first, second] = requireJudgeResults(report.material);
          if (!first || !second || report.material.some(judge => judge.verdict.overall === "insufficient-evidence")) return [];
          const met = first.verdict.criteria.filter(c => c.pass && second.verdict.criteria.some(other => other.id === c.id && other.pass));
          return [{ at: report.startedAt, met: met.length, total: first.verdict.criteria.length }];
        } catch { return []; }
      }).slice(0, 12).reverse();
    },
  };
}

async function currentReport(latest: EvaluationReport, policy: () => string, snapshot: () => ReturnType<typeof readMaterial>): Promise<EvaluationReport> {
  // The worker gives up after 36 minutes; a run still "running" well past that
  // was killed (closed tab, restart) and will never finish.
  const age = Date.now() - Date.parse(latest.startedAt);
  if (latest.status === "running" && (!Number.isFinite(age) || age > orphanedAfterMs)) {
    return { ...latest, status: "infrastructure-failed", error: "This evaluation was interrupted before it finished. Run the lesson evaluation again." };
  }
  let passingPanels = 0;
  for (const stage of ["material", "teaching"] as const) {
    const panel = latest[stage];
    if (!panel) continue;
    try { if (panelPassed(panel)) passingPanels++; }
    catch {
      latest = { ...latest, [stage]: undefined, status: "stale", error: "This result has incomplete judge evidence. Run a new evaluation." };
    }
  }
  if (latest.status === "passed" && passingPanels !== 2) {
    return { ...latest, status: "stale", error: "This result does not meet the current judge-panel acceptance rule. Run the lesson evaluation again." };
  }
  const judged = ["passed", "material-failed", "teaching-failed"].includes(latest.status);
  if (judged && latest.rubrics && (latest.rubrics.material !== materialRubricVersion || latest.rubrics.teaching !== teachingRubricVersion)) {
    return { ...latest, status: "stale", error: "The evaluation criteria have changed. Run a new evaluation." };
  }
  if ((latest.status === "passed" || (judged && latest.lessonIds?.length)) && latest.teachingPolicyHash !== policy()) {
    return { ...latest, status: "stale", error: "The teaching instructions have changed or were not recorded in this result. Run the lesson evaluation again." };
  }
  if (judged && Array.isArray(latest.lessonIds)) {
    try {
      const current = lessonMaterial(await snapshot(), latest.lessonIds);
      if (latest.materialHash && (materialHash(current) === latest.materialHash ||
        (latest.lessonScopeHash && lessonScopeHash(current, latest.lessonIds) === latest.lessonScopeHash))) return latest;
    } catch { /* The original lesson may have been removed or renamed. */ }
    return { ...latest, status: "stale", error: "The saved lesson or course files no longer match this evaluation." };
  }
  return latest;
}
