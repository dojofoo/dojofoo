import { createHash } from "node:crypto";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import type { MdxCourse } from "@dojofoo/components/server";
import { z } from "zod";

type Hook = NonNullable<NonNullable<MdxCourse["practice"]>["analysis"]>;
const name = z.string().regex(/^[\w.-]{1,48}$/u);
const report = z.strictObject({
  priority: name.optional(),
  notify: z.boolean().optional(),
  comparable: z.array(name).max(16).optional(),
  notes: z.record(name, z.string().trim().min(1).max(240)).optional(),
  regions: z.record(name, z.strictObject({
    relative: z.enum(["above", "below", "even", "limited"]),
    trend: z.enum(["up", "down", "steady"]).optional(),
    detail: z.string().trim().min(1).max(160).optional(),
  })).optional(),
  insights: z.record(name, z.json()).optional(),
  bySkill: z.record(name, z.json()).optional(),
});
type Report = z.infer<typeof report>;

// Never import a course file. The worker receives a copy of one context's
// observations. No host functions, module resolver or conversation state.
export async function analyzePractice(root: string, hook: Hook, input: unknown): Promise<Report> {
  try {
    const file = resolve(realpathSync(root), hook.file);
    if (realpathSync(file) !== file || !statSync(file).isFile() || statSync(file).size > 65536) return {};
    const source = readFileSync(file, "utf8");
    if (createHash("sha256").update(source).digest("hex") !== hook.digest) return {};
    const data = JSON.stringify(input);
    if (Buffer.byteLength(data) > 2 * 1024 * 1024) return {};
    // Resolve the installed runtime beside either the dev server or the packaged CLI.
    const { run } = createRequire(import.meta.url)("run") as typeof import("run");
    const result = await run({
      source: source + "\nreturn JSON.stringify(await analyze(JSON.parse(" + JSON.stringify(data) + ")));",
      limits: { timeoutMs: 750, memoryLimitBytes: 32 * 1024 * 1024, maxSourceBytes: 3 * 1024 * 1024,
        maxResultBytes: 32 * 1024, maxConsoleOutputBytes: 1024 },
    });
    if (result.status !== "completed" || typeof result.value !== "string") return {};
    return report.parse(JSON.parse(result.value));
  } catch {
    // Optional advice must never block saving results or completing a lesson.
    console.warn("Course practice analysis unavailable. Skipping its recommendations.");
    return {};
  }
}
