import {
  forgetLocalCourse,
  listDojoRuns,
  listEvents,
  listSessions,
  listWorkspaces,
  observeWorkspacePath,
  observeCourseRun,
  readLocalSnapshot,
  type LocalStateOptions,
} from "@dojofoo/config/local-state";
import { courseMode, dojoDir, findProjectRoot, listDojos, readCourseManifest, readDojoRc, writeDojoRc, type KataProgress } from "@dojofoo/config";
import { Hono } from "hono";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { parse as parseYaml } from "yaml";
import { closeDraftRuntime, createDraft, isManagedDraft, newestKyoshiSession, workspaceKind } from "./drafts";
import { requestOrigin } from "../request-origin";
import { senseiSessionInstructions } from "@dojofoo/agents/sensei/instructions";
import { readPrompt } from "@dojofoo/agents/prompts";
import { formatKataContext } from "@dojofoo/protocol";
import { hostedLesson } from "../../hosted/client";
import { interactiveContext, kataMaterial } from "../host-port";
import { authorizeLaunchRequest, launchToken } from "../launch-token";
import { resolveWorkspaceId } from "./workspace";
import { installStarter, starterCourseIds, uninstallCourse, updateCourse } from "./starters";
import { isLessonTrial, courseInstallations, courseTitle, findInstalledCourse, parseGithubSource, readInstalledSource, type CourseInstallation } from "@dojofoo/config/course-installations";

import { getInteractiveLesson } from "../interactive/service";
import type { MdxCourse } from "@dojofoo/components/server";

export type CoursePosition = { lessonId: string; lessonTitle: string; lessonIndex: number; totalLessons: number; completedLessons: number; complete: boolean; slide?: number; totalSlides?: number };

const DEFAULT_ACTIVE_WINDOW_MS = 5 * 60 * 1000;

function canUpdate(root: string, courseId: string) {
  const source = readInstalledSource(dojoDir(root, courseId));
  return source?.type === "github" && !source.authoring && !!parseGithubSource(source.locator);
}

function courseLessonTitles(root: string, id: string): string[] {
  const manifest = readCourseManifest(root, id);
  if (manifest.mode === "interactive") {
    return getInteractiveLesson(root, id).lessons.map(lesson => lesson.title);
  }
  return manifest.katas.map(kata => (kata.name ?? kata.template).replace(/[-_]/g, " "));
}

/** The course as one installation holds it: the only one (`findInstalledCourse`), or a run's own */
function installedCourseDescriptor(course: CourseInstallation, options: LocalStateOptions) {
  const rc = readDojoRc(course.root);
  const metadata = courseMetadata(course.root, course.id, rc.currentDojo === course.id ? rc.currentKata : null, rc.progress?.[course.id]);
  return { id: course.id, title: course.title, workspaceId: course.workspaceId, runId: observeCourseRun(course.root, course.id, options).runId,
    mode: courseMode(course.manifest), kata: metadata?.lessonId ?? null, description: course.manifest.description, version: course.manifest.version,
    author: course.manifest.author, repository: course.manifest.repository, language: metadata?.language ?? "Other", framework: metadata?.framework,
    appearance: metadata?.appearance, position: metadata?.position, tags: metadata?.tags ?? [], lessons: courseLessonTitles(course.root, course.id) };
}

type ControlRouteOptions = LocalStateOptions & {
  activeWindowMs?: number;
  installStarter?: typeof installStarter;
  uninstallCourse?: typeof uninstallCourse;
};

export function buildControlRoutes(options: ControlRouteOptions = {}) {
  const now = () => options.now ?? Date.now();
  const activeWindowMs = options.activeWindowMs ?? DEFAULT_ACTIVE_WINDOW_MS;
  const stateOptions = (): LocalStateOptions => ({
    stateHome: options.stateHome,
    now: now(),
  });

  return new Hono()
    .get("/starters", c => c.json(listWorkspaces(stateOptions()).flatMap(workspace =>
      starterCourseIds.flatMap(courseId => {
        try {
          readCourseManifest(workspace.path, courseId);
          return [{ workspaceId: workspace.id, courseId }];
        } catch { return []; }
      }),
    )))
    .post("/starters/:courseId/install", async c => {
      const origin = c.req.header("Origin");
      if (origin && origin !== requestOrigin(c.req.raw)) return c.json({ error: "Same-origin requests only." }, 403);
      const courseId = c.req.param("courseId");
      if (!starterCourseIds.some(id => id === courseId)) return c.json({ error: "Unknown starter course." }, 404);
      const body = await c.req.json().catch(() => null);
      if (!body || Object.keys(body).length) {
        return c.json({ error: "Courses install in the workspace where Dojo was started." }, 422);
      }
      const root = resolve(process.env.DOJO_PROJECT_ROOT ?? findProjectRoot());
      try {
        await (options.installStarter ?? installStarter)(root, courseId);
        return c.json({ workspaceId: observeWorkspacePath(root, stateOptions()), courseId }, 201);
      } catch (error) {
        return c.json({ error: error instanceof Error ? error.message : "The course could not be installed." }, 500);
      }
    })
    .get("/overview", (c) => {
      const cutoff = now() - activeWindowMs;
      const { workspaces, runs, sessions, events } = readLocalSnapshot(stateOptions());

      return c.json({
        workspaces: workspaces.length,
        runs: {
          total: runs.length,
          active: runs.filter((run) => run.completedAt === null).length,
          completed: runs.filter((run) => run.completedAt !== null).length,
        },
        sessions: {
          total: sessions.length,
          active: sessions.filter((session) => session.lastSeenAt >= cutoff).length,
        },
        events: events.length,
        activeWindowMs,
        generatedAt: now(),
      });
    })
    .get("/snapshot", (c) => {
      const generatedAt = now();
      return c.json({
        ...readLocalSnapshot(stateOptions()),
        activeWindowMs,
        generatedAt,
      });
    })
    .get("/courses", (c) => {
      const defaultRoot = resolve(process.env.DOJO_PROJECT_ROOT ?? process.cwd());
      const { workspaces, runs } = readLocalSnapshot(stateOptions());
      const courses = workspaces
        .flatMap((workspace) => {
          if (workspace.kind === "evaluation-trial" || isLessonTrial(workspace.path)) return [];
          try {
            const rc = readDojoRc(workspace.path);
            return listDojos(workspace.path).flatMap(dojo => {
              const run = runs.find((candidate) =>
                candidate.workspaceId === workspace.id
                && candidate.dojo === dojo
                && candidate.completedAt === null
              );
              const progress = rc.progress?.[dojo];
              const catalog = courseMetadata(workspace.path, dojo, dojo === rc.currentDojo ? rc.currentKata : null, progress);
              if (!catalog) return [];
              const lessonId = catalog.lessonId;
              const sessions = lessonSessions(workspace.path, dojo);
              const sessionId = sessions.find((session) => session.lessonId === lessonId)?.sessionId ?? null;
              return [{
                workspaceId: workspace.id,
                runId: run?.id ?? observeCourseRun(workspace.path, dojo, stateOptions()).runId,
                dojo,
                canUpdate: canUpdate(workspace.path, dojo),
                title: courseTitle(workspace.path, dojo),
                description: catalog.description,
                language: catalog.language ?? "Other",
                framework: catalog.framework ?? null,
                tags: catalog.tags ?? [],
                mode: catalog.mode,
                kata: lessonId,
                position: catalog.position,
                appearance: catalog.appearance,
                author: catalog.author,
                credit: catalog.credit,
                path: workspace.path,
                workspaceName: basename(workspace.path),
                sessionId,
                sessions,
                lastSeenAt: run?.lastSeenAt ?? workspace.lastSeenAt,
                selected: resolve(workspace.path) === defaultRoot,
              }];
            });
          } catch {
            return [];
          }
        })
        .sort((left, right) => right.lastSeenAt - left.lastSeenAt);
      const ids = new Set<string>();
      for (const course of courses) {
        if (ids.has(course.dojo)) return c.json({ error: `Course ${course.title} has multiple installations. Remove the extra installation before opening it.` }, 409);
        ids.add(course.dojo);
      }
      return c.json(courses);
    })
    .post("/courses/:courseId/update", async c => {
      try { authorizeLaunchRequest(c.req.raw); }
      catch { return c.json({ error: "launch_token_invalid" }, 403); }
      try {
        const course = findInstalledCourse(c.req.param("courseId"), stateOptions());
        if (!canUpdate(course.root, course.id)) return c.json({ error: "Only installed GitHub learner courses can be updated here." }, 422);
        await updateCourse(course.root, course.id);
        return c.json({ ok: true });
      } catch (error) {
        return c.json({ error: error instanceof Error ? error.message : "Course update failed." }, 409);
      }
    })
    .delete("/courses/:courseId", async c => {
      const origin = c.req.header("Origin");
      if (origin && origin !== requestOrigin(c.req.raw)) return c.json({ error: "Same-origin requests only." }, 403);
      let course;
      try { course = findInstalledCourse(c.req.param("courseId"), stateOptions()); }
      catch (error) { return c.json({ error: error instanceof Error ? error.message : String(error) }, 404); }
      await (options.uninstallCourse ?? uninstallCourse)(course.root, course.id);
      const rc = readDojoRc(course.root);
      if (rc.progress) delete rc.progress[course.id];
      writeDojoRc(course.root, rc);
      for (const name of ["web.json", "interactive.json"]) {
        const path = resolve(course.root, ".dojo", name);
        if (!existsSync(path)) continue;
        const state = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
        for (const section of Object.values(state)) if (section && typeof section === "object" && !Array.isArray(section)) {
          for (const key of Object.keys(section)) if (key === course.id || key.startsWith(`${course.id}/`)) delete (section as Record<string, unknown>)[key];
        }
        writeFileSync(path, JSON.stringify(state, null, 2) + "\n");
      }
      forgetLocalCourse(course.workspaceId, course.id, stateOptions());
      return c.body(null, 204);
    })
    .delete("/authoring/:workspaceId", async c => {
      const origin = c.req.header("Origin");
      if (origin && origin !== requestOrigin(c.req.raw)) return c.json({ error: "Same-origin requests only." }, 403);
      const workspace = listWorkspaces(stateOptions()).find(item => item.id === c.req.param("workspaceId"));
      if (!workspace) return c.json({ error: "This authoring course does not exist." }, 404);
      if (workspaceKind(workspace, stateOptions()) !== "draft") return c.json({ error: "This workspace is not an authoring course." }, 422);
      const managed = isManagedDraft(workspace.path, stateOptions());
      await closeDraftRuntime(workspace.path);
      if (managed) rmSync(workspace.path, { recursive: true });
      forgetLocalCourse(workspace.id, null, stateOptions());
      return c.body(null, 204);
    })
    .get("/courses/:courseId", c => {
      try {
        return c.json(installedCourseDescriptor(findInstalledCourse(c.req.param("courseId"), stateOptions()), stateOptions()));
      } catch (error) { return c.json({ error: error instanceof Error ? error.message : String(error) }, 404); }
    })
    .get("/learning-sessions/:sessionId/sensei", async c => {
      try { authorizeLaunchRequest(c.req.raw); }
      catch { return c.json({ error: "launch_token_invalid" }, 403); }
      const run = listDojoRuns(stateOptions()).find(item => item.id === c.req.param("sessionId"));
      const course = run && courseInstallations(run.dojo, stateOptions(), run.workspaceId)[0];
      if (!course) return c.json({ error: "Course unavailable." }, 404);
      const mode = courseMode(course.manifest);
      const selected = c.req.query("lesson");
      const lesson = mode === "interactive" ? await interactiveContext(course.root, course.id)
        : await kataMaterial(course.root, course.id, selected ?? installedCourseDescriptor(course, stateOptions()).kata ?? "");
      const instructions = senseiSessionInstructions({
        mode, guidance: lesson.guidance ?? "", lesson: lesson.kind === "kata" ? lesson.lesson : undefined,
      }, name => name === "NATIVE.md" ? "" : readPrompt(`sensei/contracts/${name}`));
      c.header("Cache-Control", "no-store");
      return c.json({ instructions, context: lesson.kind === "kata" ? formatKataContext(lesson) : { ...lesson, lesson: hostedLesson(lesson.lesson) } });
    })
    .get("/learning-sessions/:sessionId", c => {
      const run = listDojoRuns(stateOptions()).find(item => item.id === c.req.param("sessionId"));
      if (!run) return c.json({ error: "This learning session does not exist." }, 404);
      try {
        // The run's own installation: a trial installs its draft's course under the same id in another workspace (decision 5)
        const course = courseInstallations(run.dojo, stateOptions(), run.workspaceId)[0];
        if (!course) throw new Error("This course installation has been removed.");
        return c.json(installedCourseDescriptor(course, stateOptions()));
      } catch (error) { return c.json({ error: error instanceof Error ? error.message : String(error) }, 404); }
    })
    .get("/workspaces", (c) => c.json(listWorkspaces(stateOptions())))
    // The page's token for state-changing agent routes; only the UI's own pages can read it
    .get("/launch-token", (c) => {
      const origin = c.req.header("Origin");
      const site = c.req.header("Sec-Fetch-Site");
      if ((origin && origin !== requestOrigin(c.req.raw)) || (site && site !== "same-origin" && site !== "none")) {
        return c.json({ error: "Same-origin requests only." }, 403);
      }
      c.header("Cache-Control", "no-store");
      return c.json({ token: launchToken() });
    })
    .post("/authoring", async (c) => {
      const origin = c.req.header("Origin");
      if (origin && origin !== requestOrigin(c.req.raw)) return c.json({ error: "Same-origin requests only." }, 403);
      let body: unknown;
      try { body = await c.req.json(); }
      catch { return c.json({ error: "Invalid draft request." }, 400); }
      if (!body || typeof body !== "object" || Array.isArray(body)
        || Object.keys(body).some(key => key !== "name" && key !== "style")
        || !("name" in body) || typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > 120
        || /[\u0000-\u001f\u007f]/u.test(body.name) || ("style" in body && body.style !== "katas")) {
        return c.json({ error: "Choose a course name of 1–120 characters. Only kata drafts are supported." }, 422);
      }
      try { return c.json(createDraft(body.name.trim(), stateOptions()), 201); }
      catch (error) { return c.json({ error: error instanceof Error ? error.message : "Could not create the draft." }, 500); }
    })
    .get("/authoring", (c) => c.json(listWorkspaces(stateOptions()).flatMap((workspace) => {
      try {
        if (workspaceKind(workspace, stateOptions()) !== "draft") return [];
        // A legacy ACP draft has no Eve session to resume
        const session = newestKyoshiSession(workspace.path);
        const manifest = readCourseManifestSource(workspace.path);
        return [{
          workspaceId: workspace.id,
          path: workspace.path,
          name: String(manifest.title ?? manifest.name ?? basename(workspace.path)),
          appearance: manifest.appearance,
          description: String(manifest.description ?? "Course draft"),
          mode: String(manifest.mode ?? "katas"),
          sessionId: session?.id ?? null,
          lastSeenAt: workspace.lastSeenAt,
        }];
      } catch {
        return [];
      }
    }).sort((left, right) => right.lastSeenAt - left.lastSeenAt)))
    .get("/runs", (c) => {
      const status = c.req.query("status");
      const runs = listDojoRuns(stateOptions()).filter((run) => {
        if (status === "active") return run.completedAt === null;
        if (status === "completed") return run.completedAt !== null;
        return true;
      });
      return c.json(runs.map((run) => ({
        ...run,
        active: run.completedAt === null,
      })));
    })
    .get("/sessions", (c) => {
      const activeOnly = c.req.query("status") === "active";
      const cutoff = now() - activeWindowMs;
      const sessions = listSessions(stateOptions())
        .map((session) => ({ ...session, active: session.lastSeenAt >= cutoff }))
        .filter((session) => !activeOnly || session.active);
      return c.json(sessions);
    })
    .get("/events", (c) => {
      const requestedLimit = Number.parseInt(c.req.query("limit") ?? "100", 10);
      const limit = Number.isFinite(requestedLimit)
        ? Math.min(Math.max(requestedLimit, 1), 1000)
        : 100;
      return c.json(listEvents(stateOptions()).slice(-limit).reverse());
    });
}

export const controlRoutes = buildControlRoutes();

function readCourseManifestSource(root: string): Record<string, unknown> {
  return parseYaml(readFileSync(resolve(root, "dojo.yaml"), "utf8")) as Record<string, unknown>;
}

function courseMetadata(
  root: string,
  dojo: string,
  currentLesson: string | null,
  progress?: KataProgress,
) {
  try {
    const catalog = readCourseManifest(root, dojo);
    const mode = courseMode(catalog);
    const lessonId = "katas" in catalog ? continuationLesson(catalog.katas, currentLesson, progress) : null;
    let position: CoursePosition | undefined;
    let credit: MdxCourse["credit"];
    if (catalog.mode === "interactive") {
      const saved = getInteractiveLesson(root, dojo);
      credit = saved.structure?.course.credit;
      position = { lessonId: saved.lessonId, lessonTitle: saved.lessonTitle, lessonIndex: saved.lessonIndex,
        totalLessons: saved.course?.lessons ?? saved.lessons.length, completedLessons: saved.completedLessons, complete: saved.complete,
        slide: Math.min(saved.step + 1, saved.totalSteps), totalSlides: saved.totalSteps };
    } else if (lessonId && "katas" in catalog) {
      const lessonIndex = catalog.katas.findIndex(item => (item.name ?? basename(dirname(item.template))) === lessonId);
      const completedLessons = catalog.katas.filter(item => progress?.completed?.includes(item.name ?? basename(dirname(item.template)))).length;
      position = { lessonId, lessonTitle: (catalog.katas[lessonIndex]?.name ?? lessonId).replace(/[-_]/g, " "), lessonIndex,
        totalLessons: catalog.katas.length, completedLessons, complete: completedLessons === catalog.katas.length };
    }
    return {
      mode, appearance: catalog.appearance, author: catalog.author, credit,
      description: catalog.description,
      language: catalog.language ?? "Other",
      framework: catalog.framework ?? null,
      tags: catalog.tags ?? [],
      lessonId, position,
    };
  } catch {
    return null;
  }
}

function continuationLesson(
  lessons: Array<{ name?: string; template: string; prerequisites?: string[] }>,
  currentLesson: string | null,
  progress?: KataProgress,
): string | null {
  const named = lessons.map((lesson) => ({
    ...lesson,
    id: lesson.name ?? basename(dirname(lesson.template)),
  }));
  const known = new Set(named.map((lesson) => lesson.id));
  if (currentLesson && known.has(currentLesson)) return currentLesson;
  if (progress?.lastActive && known.has(progress.lastActive)) return progress.lastActive;

  const completed = new Set(progress?.completed ?? []);
  return named.find((lesson) =>
    !completed.has(lesson.id)
    && (lesson.prerequisites ?? []).every((prerequisite) => completed.has(prerequisite))
  )?.id ?? named.at(-1)?.id ?? null;
}

/** A course's Sensei conversations per lesson, newest first, from the workspace's session records (read synchronously, so the
 *  `/courses` handler stays synchronous; step-5 plan, decision 32) */
function lessonSessions(root: string, dojo: string): Array<{ lessonId: string; sessionId: string }> {
  try {
    const { sessions } = JSON.parse(readFileSync(resolve(root, ".dojo", "agent-sessions.json"), "utf8")) as {
      sessions?: Array<{ id?: unknown; persona?: unknown; courseId?: unknown; lessonId?: unknown; createdAt?: unknown }>;
    };
    return (sessions ?? []).filter(record => record.persona === "sensei" && record.courseId === dojo && typeof record.lessonId === "string" && typeof record.id === "string")
      .sort((left, right) => String(right.createdAt ?? "").localeCompare(String(left.createdAt ?? "")))
      .map(record => ({ lessonId: record.lessonId as string, sessionId: record.id as string }));
  } catch {
    return [];
  }
}
