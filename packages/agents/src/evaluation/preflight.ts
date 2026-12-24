import { readdir, readFile } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { chapterCurriculum, courseContent, courseRelativePath, kataTestTemplate } from "@dojofoo/config";
import { parse, YAMLParseError } from "yaml";
import { EvaluationRefused, MaterialFailure } from "./failure.ts";

/** Free, deterministic lesson checks: the "unit tests" of a lesson that run on
 * every save and before any paid trial. They catch what needs no judge: a
 * empty guidance, an unfilled placeholder, excessive context, or missing checks.
 * Headings and teaching quality are not deterministically graded here.
 */
export const senseiWordBudget = 450;

export type LessonPreflight = { lessonId: string; pass: boolean; findings: string[] };

const stripCode = (text: string) => text.replace(/```[\s\S]*?```/gu, "").replace(/`[^`\n]*`/gu, "");
const words = (text: string) => text.split(/\s+/u).filter(word => /[\p{L}\p{N}]/u.test(word)).length;

export function checkSensei(text: string, { mdx = false } = {}): string[] {
  const findings: string[] = [];
  const prose = stripCode(text);
  if (!text.trim()) findings.push("Add lesson-specific teaching material to SENSEI.");
  // MDX uses braces for expressions, so only Markdown is checked for leftovers.
  const leftovers = mdx ? [] : [...prose.matchAll(/\{[^{}\n]*\s[^{}\n]*\}/gu)].map(match => match[0]);
  if (leftovers.length) findings.push(`Replace the template placeholders: ${leftovers.slice(0, 3).join(", ")}.`);
  const count = words(text);
  if (count > senseiWordBudget) findings.push(`Cut SENSEI to one screen: ${count} words, budget ${senseiWordBudget}. Keep lesson-specific knowledge; drop scripted replies and restated policy.`);
  return findings;
}

/** A new lesson starts with `it.todo` rungs; they must become real checks. */
export function checkTests(text: string): string[] {
  if (/\b(?:it|test)\.todo\(/u.test(text)) return ["Turn the todo checks into real tests."];
  if (!/\b(?:it|test)(?:\.each\([^)]*\))?\(/u.test(text)) return ["Write the lesson's checks: the easiest win first, then one test per stumbling point."];
  return [];
}

/** Preflight the named lessons, or every lesson in `dojo.yaml`. */
export async function preflightLessons(root: string, lessonIds?: string[]): Promise<LessonPreflight[]> {
  const manifest = parse(await readFile(resolve(root, "dojo.yaml"), "utf8")) as Record<string, unknown>;
  const entries = Array.isArray(manifest.chapters) ? chapterCurriculum(manifest).katas : (manifest.katas ?? []) as Array<{ name: string; template: string; chapter?: { id: string } }>;
  const katas = entries.filter(entry => entry?.name && (!lessonIds || lessonIds.includes(String(entry.name))));
  const content = courseContent(root, manifest);
  return Promise.all(katas.map(async ({ name, template }) => {
    const findings: string[] = [];
    if (!content.intro?.content.trim()) findings.push("Add learner-facing course content in README.md.");
    const entry = entries.find(entry => entry.name === name);
    const chapterId = entry && "chapter" in entry ? (entry.chapter as { id: string }).id : "default";
    const chapter = content.chapters.find(chapter => chapter.id === chapterId);
    if (!chapter?.intro?.content.trim()) findings.push(`Add the chapter introduction in ${chapter?.path ?? "src"}/INTRO.md or INTRO.mdx.`);
    if (!content.lessons.find(lesson => lesson.id === name)?.intro?.content.trim()) findings.push(`Add the lesson introduction beside ${template} in INTRO.md or INTRO.mdx.`);
    if (!courseRelativePath(template)) return { lessonId: String(name), pass: false, findings: ["Add a course-relative template path in dojo.yaml."] };
    const folder = resolve(root, dirname(String(template)));
    const files = await readdir(folder).catch(() => [] as string[]);
    const testPath = kataTestTemplate(template);
    if (!files.includes(basename(template))) findings.push(`Add the learner scaffold ${template}.`);
    if (!files.includes(basename(testPath))) findings.push(`Add the lesson's checks in ${testPath}.`);
    else findings.push(...checkTests(await readFile(resolve(root, testPath), "utf8")));
    const sensei = ["SENSEI.mdx", "SENSEI.md"].find(file => files.includes(file));
    if (!sensei) findings.push(`Fill SENSEI.tmpl into ${dirname(String(template))}/SENSEI.md.`);
    else findings.push(...checkSensei(await readFile(resolve(folder, sensei), "utf8"), { mdx: sensei.endsWith(".mdx") }));
    return { lessonId: String(name), pass: !findings.length, findings };
  }));
}

/** The checks an evaluation request passes before any attempt is spent: one lesson or two distinct ones, a well-formed dojo.yaml that
 *  lists them with templates, then the free lesson preflight. Throws EvaluationRefused("invalid_request") or MaterialFailure. */
export async function checkEvaluationRequest(root: string, lessonIds: string[]): Promise<void> {
  if (!lessonIds.length || lessonIds.length > 2 || new Set(lessonIds).size !== lessonIds.length) {
    throw new EvaluationRefused("invalid_request", "Evaluate one lesson or two distinct lessons for continuity");
  }
  const source = await readFile(resolve(root, "dojo.yaml"), "utf8");
  let manifest;
  try { manifest = parse(source); }
  catch (error) {
    if (error instanceof YAMLParseError) throw new MaterialFailure(`Invalid authored dojo.yaml: ${error.message}`);
    throw error;
  }
  if (!manifest || typeof manifest !== "object") throw new MaterialFailure("Invalid authored dojo.yaml: expected a course");
  const curriculum = manifest.chapters === undefined ? undefined : chapterCurriculum(manifest);
  if (curriculum?.errors.length) throw new MaterialFailure(`Invalid authored dojo.yaml: ${curriculum.errors.join("\n")}`);
  const entries = curriculum?.katas ?? manifest.katas;
  if (!Array.isArray(entries)) {
    throw new MaterialFailure("Invalid authored dojo.yaml: expected a katas list");
  }
  if (entries.some((entry: unknown) => !entry || typeof entry !== "object" || !("name" in entry) || typeof entry.name !== "string" || !entry.name.trim())) {
    throw new MaterialFailure("Invalid authored dojo.yaml: each kata needs a name");
  }
  const names = new Set<string>();
  for (const { name } of entries as Array<{ name: string }>) {
    if (names.has(name)) throw new MaterialFailure(`Duplicate lesson ID: ${name}. Keep one entry in dojo.yaml.`);
    names.add(name);
  }
  if (!lessonIds.every(id => names.has(id))) {
    throw new EvaluationRefused("invalid_request", "Evaluation lesson is not in this course");
  }
  for (const id of lessonIds) {
    const template = entries.find(entry => entry.name === id)?.template;
    if (typeof template !== "string" || !template.trim()) throw new MaterialFailure(`Lesson ${id} needs a template`);
  }
  // Free checks first: a structural gap never spends a paid attempt.
  const failing = (await preflightLessons(root, lessonIds)).filter(({ pass }) => !pass);
  if (failing.length) {
    throw new MaterialFailure(`Lesson preflight failed; no attempt was used.\n${failing.map(({ lessonId, findings }) => `${lessonId}:\n${findings.map(finding => `- ${finding}`).join("\n")}`).join("\n")}`);
  }
}
