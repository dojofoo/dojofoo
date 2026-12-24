import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, realpathSync } from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";
import { promisify } from "node:util";
import { dojoDir } from "@dojofoo/config";
import { withPathLock, writeFileAtomic } from "@dojofoo/harness/persona";
import type { CourseComponent, CourseNode } from "@dojofoo/components/server";
import type { TestReport } from "../lesson/service";
import { sectionRun } from "./section-service";

const execute = promisify(execFile);
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
function editor(root: string, course: string) {
  const run = sectionRun(root, course);
  const lesson = run?.context().lesson;
  if (!run || lesson?.activity !== "Editor") throw new Error("The current lesson does not contain an editor.");
  const directory = realpathSync(dojoDir(root, course));
  const asset = (path: string) => {
    const target = realpathSync(resolve(directory, dirname(lesson.source), path));
    const rel = relative(directory, target);
    if (rel === ".." || rel.startsWith(`..${sep}`) || rel.startsWith(sep)) throw new Error("Editor resource escapes the course.");
    return target;
  };
  const components: CourseComponent[] = [];
  const visit = (nodes: CourseNode[]) => nodes.forEach(node => { if (node.kind === "component") { components.push(node); visit(node.children); } });
  visit(lesson.document);
  const component = components.find(node => node.name === "Editor")!;
  const file = asset(String(component.props.file));
  const files = components.filter(node => node.name === "Tests").flatMap(node => (node.props.files as string[]).map(asset));
  return { run, lesson, file, files, directory };
}

export function readEditorSection(root: string, course: string) {
  const { run, lesson, file, directory } = editor(root, course);
  return { file: relative(directory, file).split(sep).join("/"), code: readFileSync(file, "utf8"), report: run.read().checks[lesson.id]?.report ?? null };
}

export async function saveEditorSection(root: string, course: string, code: string): Promise<void> {
  const { run, lesson, file } = editor(root, course);
  await withPathLock(file, async () => {
    await run.invalidateCheck(lesson.id);
    await writeFileAtomic(file, code);
  });
}

/** Initial editor example uses Node's built-in runner, reporting the declared
 * command as one aggregate check. It does not invent per-test results. */
export async function checkEditorSection(root: string, course: string): Promise<TestReport> {
  const { run, lesson, file, files, directory } = editor(root, course);
  if (!files.length) throw new Error("The editor has no declared checks.");
  return withPathLock(file, async () => {
    const sourceHash = hash(readFileSync(file, "utf8"));
    const started = Date.now();
    const startedState = await run.startCheck(lesson.id, sourceHash);
    const attempt = startedState.checks[lesson.id].id;
    let failed = false; let output = "";
    try { const result = await execute(process.execPath, ["--test", ...files], { cwd: directory, timeout: 30_000, maxBuffer: 1024 * 1024 }); output = result.stdout; }
    catch (error) { failed = true; const result = error as Error & { stdout?: string; stderr?: string }; output = result.stderr || result.stdout || result.message; }
    if (hash(readFileSync(file, "utf8")) !== sourceHash) { await run.invalidateCheck(lesson.id); throw new Error("The code changed while its checks ran. Check the current version again."); }
    const report: TestReport = { total: 1, passed: failed ? 0 : 1, failed: failed ? 1 : 0, skipped: 0,
      complete: !failed, durationMs: Date.now() - started,
      tests: [{ name: "Declared Node checks", suite: [], status: failed ? "failed" : "passed", failureMessages: failed ? [output] : [] }] };
    await run.recordCheck(lesson.id, report, sourceHash, attempt);
    return report;
  });
}
