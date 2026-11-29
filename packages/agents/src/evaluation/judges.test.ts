import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { criterionIds, judgeMaterial, judgePanel, judgePrompt, judgeSchema } from "./judges";

const directories: string[] = [];
afterEach(async () => {
  vi.unstubAllEnvs();
  await Promise.all(directories.splice(0).map(directory => rm(directory, { recursive: true, force: true })));
});
const verdict = {
  criteria: criterionIds.map(id => ({ id, pass: true, evidence: `Evidence for ${id}`, improvement: "None" })),
  overall: "pass", limitation: "Fixture",
};

it("judgePanel asks two isolated judges, parses fenced or bare JSON and fails on a malformed verdict", async () => {
  const directory = await mkdtemp(join(tmpdir(), "dojo-judge-panel-")); directories.push(directory);
  const calls: Array<{ judge: string; prompt: string }> = [];
  const evidence = { "SENSEI.md": "Lesson guidance" };
  const panel = await judgePanel(evidence, AbortSignal.timeout(5000), async (judge, prompt) => {
    calls.push({ judge, prompt });
    return judge === "judge-1" ? JSON.stringify(verdict) : `\`\`\`json\n${JSON.stringify(verdict)}\n\`\`\``;
  }, { directory });
  expect(calls.map(call => call.judge)).toEqual(["judge-1", "judge-2"]);
  expect(calls[0]!.prompt).toBe(judgePrompt(evidence, judgeSchema));
  expect(calls[1]!.prompt).toBe(calls[0]!.prompt);
  expect(panel.map(result => result.judge)).toEqual(["judge-1", "judge-2"]);
  expect(panel[0]).toMatchObject({ root: directory, verdict: { overall: "pass" } });
  expect(await readFile(join(directory, "prompt.txt"), "utf8")).toBe(calls[0]!.prompt);
  expect(JSON.parse(await readFile(join(directory, "schema.json"), "utf8"))).toEqual(judgeSchema);
  expect(JSON.parse(await readFile(join(directory, "judge-2.json"), "utf8")).answer).toContain("```json");
  await expect(judgePanel(evidence, AbortSignal.timeout(5000), async judge => judge === "judge-1" ? JSON.stringify(verdict) : "It looks fine.", { directory }))
    .rejects.toThrow("judge-2 returned no valid verdict");
  await expect(judgePanel(evidence, AbortSignal.timeout(5000), async () => JSON.stringify({ ...verdict, overall: "maybe" }), { directory })).rejects.toThrow();
});

/** Stand-in `codex` and `claude` executables first on PATH: each logs its arguments and stdin, then answers the verdict the way the
 *  real CLI does (Codex in its --output-last-message file, Claude as structured_output on stdout). */
async function judgeCommands() {
  const bin = await mkdtemp(join(tmpdir(), "dojo-judge-bin-")); directories.push(bin);
  const log = join(bin, "calls.jsonl");
  const script = (answer: string) => [
    "#!/usr/bin/env node",
    'const fs = require("node:fs");',
    "const args = process.argv.slice(2);",
    `fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ command: require("node:path").basename(process.argv[1]), args, stdin: fs.readFileSync(0, "utf8") }) + "\\n");`,
    answer,
  ].join("\n");
  await writeFile(join(bin, "package.json"), '{"type":"commonjs"}');
  await writeFile(join(bin, "codex"), script(`fs.writeFileSync(args[args.indexOf("--output-last-message") + 1], ${JSON.stringify(JSON.stringify(verdict))});`), { mode: 0o755 });
  await writeFile(join(bin, "claude"), script(`process.stdout.write(${JSON.stringify(JSON.stringify({ structured_output: verdict }))});`), { mode: 0o755 });
  vi.stubEnv("PATH", `${bin}:${process.env.PATH}`);
  return async () => (await readFile(log, "utf8")).trim().split("\n").map(line => JSON.parse(line) as { command: string; args: string[]; stdin: string });
}

it.each([["codex", ["codex", "codex"]], ["mixed", ["claude", "codex"]]])("judgeMaterial runs the %s judge pair as isolated CLI processes", async (selection, commands) => {
  vi.stubEnv("DOJOFOO_EVAL_JUDGES", selection);
  const calls = await judgeCommands();
  const panel = await judgeMaterial({ "SENSEI.md": "Lesson guidance" }, AbortSignal.timeout(10_000));
  directories.push(panel[0]!.root);
  const log = await calls();
  expect(log.map(call => call.command).sort()).toEqual(commands);
  expect(new Set(panel.map(result => result.judge)).size).toBe(2);
  expect(panel.map(result => result.verdict.overall)).toEqual(["pass", "pass"]);
  const prompt = await readFile(join(panel[0]!.root, "prompt.txt"), "utf8");
  for (const call of log) expect(call.stdin).toBe(prompt);
  // Two Codex judges never share an output file
  const outputs = log.filter(call => call.command === "codex").map(call => call.args[call.args.indexOf("--output-last-message") + 1]);
  expect(new Set(outputs).size).toBe(outputs.length);
});

it("judgeMaterial refuses an unknown judge selection", async () => {
  vi.stubEnv("DOJOFOO_EVAL_JUDGES", "unknown");
  await expect(judgeMaterial({ "SENSEI.md": "Lesson guidance" }, AbortSignal.timeout(10_000))).rejects.toThrow("Evaluation judges");
});
