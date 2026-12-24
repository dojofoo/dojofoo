import { defineDynamic, defineTool } from "@dojofoo/harness/tools";
import { lessonCapabilities, uiCapabilities, type LessonCheck, type SenseiSessionInfo } from "@dojofoo/protocol";
import { z } from "zod";
import { senseiHostPort, type SenseiRuntime } from "./agent.ts";

type Runtime = () => Promise<Pick<SenseiRuntime, "hostPort">>;
type Kata = "check" | "observe" | "show";

const observation = z.object({
  category: z.enum(["uncertainty", "understanding", "misconception", "support", "transfer"]),
  interpretation: z.string().trim().min(1).max(240),
  status: z.enum(["active", "resolved"]),
  source: z.object({ sessionId: z.string(), messageId: z.string(), sha256: z.string().regex(/^[a-f0-9]{64}$/u) }).strict(),
  replaces: z.string().optional(),
}).strict();

const tools = {
  check: { description: lessonCapabilities.check.description, inputSchema: z.object({}).strict(), label: "Checking the learner's work" },
  observe: { description: lessonCapabilities.observe.description, inputSchema: observation, label: "Noting what the learner shows" },
  show: { description: uiCapabilities.show.description, inputSchema: z.object({ fragmentId: z.string().min(1) }).strict(), label: "Showing a lesson fragment" },
} as const;

/** The session's course mode, once per session (`["sensei-mode", <session>]`); a host without a host port teaches no kata. */
async function modeOf(runtime: Runtime, ctx: { session: { id: string }; memo<T>(key: unknown, run: () => Promise<T>): Promise<T> }) {
  const port = senseiHostPort(await runtime());
  if (!port) return { port, mode: "interactive" as const };
  return { port, mode: await ctx.memo(["sensei-mode", ctx.session.id], async () => (await port.call<SenseiSessionInfo>("session", ctx.session.id, {})).mode) };
}

/** A kata tool (D17): left out (`null`) for an interactive course; for a kata it calls the host port's `check`, `observe` or `show`,
 *  keyed `<session>:<callId>`, so a rerun step is answered once. */
export function createKataTool(runtime: Runtime, kind: Kata) {
  const tool = tools[kind];
  return defineDynamic(async ctx => {
    const { port, mode } = await modeOf(runtime, ctx as never);
    if (mode !== "katas" || !port) return null;
    return defineTool({
      description: tool.description,
      inputSchema: tool.inputSchema as z.ZodType<Record<string, unknown>>,
      label: { start: () => tool.label },
      execute: async (input, context) => {
        const key = `${context.session.id}:${context.callId}`;
        if (kind === "check") return port.call<LessonCheck>("check", context.session.id, {}, key);
        return port.call(kind, context.session.id, input, key);
      },
    });
  });
}

/** A model requests the same course actions as the native controls; the host checks grants. */
export function createCourseActionTool(runtime: Runtime) {
  return defineDynamic(async ctx => {
    const port = senseiHostPort(await runtime());
    if (!port) return null;
    const session = await port.call<SenseiSessionInfo>("session", ctx.session.id, {});
    if (session.courseFormat !== "mdx-course") return null;
    return defineTool({
      description: "Read dojo_context for sectionId and availableActions. On learner request use slide.finish to advance or lesson.finish to complete. Use practice.recommend to suggest a completed lesson or attempted challenge from reviewable. For practice.configure pass practiceToken, setting and value from settings to start a fresh try with that setting. For practice.restart pass practiceToken to replay the current lesson, or specify lessonId and optionally challengeId for a targeted repeat. When available, practice.watch takes practiceToken, setting off/gain/drop/both and an optional percentage value (10 to 100). When listed, practice.map shows the course’s measured skill map in chat on learner request or a course checkpoint. Pass chapterId from mapChapters to limit it to that chapter. When listed, practice.find looks up one to eight skills and their time windows, matching drills and availability without changing the course. practice.assign offers a choice in chat with practiceToken, a short reason and one to three observed skills, or up to eight indexed skills with practice.find. Follow practiceSkill when present. For practice.assign or practice.update you can choose a pattern listed in practicePatterns and an optional plain-text example (48 characters or 180 with practice.find). If practiceSlots is listed, challenges can supply up to that many custom titles, plain text lines and retry variants. Use practice.update to shorten an offered or active custom set only at the learner’s request. The learner must accept to start. Choose setting once, repeat or target with a positive numeric value. With the current practiceToken use practice.update to revise the drill or goal, practice.lock to close it or practice.remove to clear it. Never interrupt a later challenge based on an old report. Practice preserves scores. Wait for confirmation before claiming success.",
      inputSchema: z.object({
        action: z.enum(["slide.finish", "lesson.finish", "practice.recommend", "practice.configure", "practice.restart",
          "practice.find", "practice.map", "practice.watch", "practice.assign", "practice.update", "practice.lock", "practice.remove"]), sectionId: z.string().min(1), chapterId: z.string().min(1).optional(),
        skills: z.array(z.string().min(1).max(48)).min(1).max(8).optional(),
        challenges: z.array(z.object({ title: z.string().min(1).max(64), text: z.string().min(1).max(180),
          retry: z.string().min(1).max(180) }).strict()).min(1).optional(),
        pattern: z.string().min(1).max(32).optional(), example: z.string().min(1).max(180).optional(),
        practiceToken: z.string().optional(), setting: z.string().optional(), value: z.union([z.string(), z.boolean(), z.number()]).optional(),
        lessonId: z.string().min(1).optional(), challengeId: z.string().min(1).optional(), reason: z.string().min(1).max(180).optional(),
      }).strict(),
      label: { start: () => "Updating course progress" },
      execute: (input, context) => port.call("course.action", context.session.id, input, `${context.session.id}:${context.callId}`),
    });
  });
}
