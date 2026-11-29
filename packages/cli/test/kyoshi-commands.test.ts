import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { scaffoldAuthoringWorkspace } from "@dojofoo/agents/scaffold";
import { readAuthoringDraft } from "@dojofoo/agents/service";
import { execFileSync, spawn } from "node:child_process";
import { kyoshi } from "../src/commands/kyoshi";
import { writeEvaluationSettings } from "@dojofoo/agents/evaluation/settings";
import { listWorkspaces } from "@dojofoo/config/local-state";
import { realpathSync } from "node:fs";

// Child processes are the boundary: mise tasks run through execFileSync, the UI and the browser through spawn
vi.mock("node:child_process", async importOriginal => ({
  ...await importOriginal<typeof import("node:child_process")>(),
  execFileSync: vi.fn(),
  spawn: vi.fn(),
}));

let root: string;
let home: string;
let stdout: string[];
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "dojo-kyoshi-command-"));
  // A user home without mise, so any attempt to find or install it is visible at the boundary
  home = mkdtempSync(join(tmpdir(), "dojo-kyoshi-home-"));
  vi.stubEnv("HOME", home);
  vi.stubEnv("PATH", process.env.PATH ?? "");
  vi.stubEnv("DOJOFOO_HOME", join(home, ".dojofoo"));
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("unexpected network request"); }));
  scaffoldAuthoringWorkspace({ root, style: "katas", name: "Commands" });
  stdout = [];
  vi.spyOn(process.stdout, "write").mockImplementation(chunk => { stdout.push(String(chunk)); return true; });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  rmSync(root, { recursive: true, force: true });
  rmSync(home, { recursive: true, force: true });
});

function installMise(): string {
  const executable = join(home, ".local/bin/mise");
  mkdirSync(join(home, ".local/bin"), { recursive: true });
  writeFileSync(executable, "#!/bin/sh\n", { mode: 0o755 });
  return executable;
}

it("discovers commands without opening a session or installing tools", async () => {
  await kyoshi(root, ["--help"]);
  expect(stdout.join("")).toContain("inspect");
  expect(stdout.join("")).not.toContain("evaluate");
  expect(spawn).not.toHaveBeenCalled();
  expect(execFileSync).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

it.each(["lesson", "setup", "check", "inspect"])("%s help never mutates the course or starts work", async action => {
  await kyoshi(root, [action, "--help"]);
  expect(stdout.join("")).toContain("Usage:");
  expect(readAuthoringDraft(root).lessons).toEqual([]);
  expect(spawn).not.toHaveBeenCalled();
  expect(execFileSync).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

it("rejects unknown lesson flags instead of creating a lesson named after them", async () => {
  await expect(kyoshi(root, ["lesson", "--unknown"])).rejects.toThrow("Usage:");
  expect(readAuthoringDraft(root).lessons).toEqual([]);
});

it("adds one lesson and inspects the same course without starting an agent", async () => {
  await kyoshi(root, ["lesson", "Array", "boundaries"]);
  await kyoshi(root, ["inspect"]);
  const draft = readAuthoringDraft(root);
  expect(draft.lessons).toHaveLength(1);
  expect(draft.lessons[0].templatePath).toMatch(/\/kata\.ts$/);
  expect(JSON.parse(stdout[0]!)).toEqual({ lessonId: draft.lessons[0].id });
  expect(stdout.at(-1)).toBe(`${JSON.stringify({ ...draft, evaluation: null })}\n`);
  expect(spawn).not.toHaveBeenCalled();
});

it("exposes only evaluation consent to the agent, not worker paths or credentials", async () => {
  await writeEvaluationSettings(root, { enabled: true, teacher: { harness: "codex", model: "gpt-6-astra" } });
  await kyoshi(root, ["inspect"]);
  const output = stdout.at(-1);
  expect(JSON.parse(String(output)).evaluation).toEqual({ enabled: true });
  expect(output).not.toContain("workerPath");
});

for (const task of ["setup", "check"]) {
  it(`runs ${task} through the user's mise in the course, never the user's pnpm`, async () => {
    const mise = installMise();
    await kyoshi(root, [task]);
    expect(execFileSync).toHaveBeenCalledExactlyOnceWith(mise, ["run", task], { cwd: root, stdio: "inherit" });
    expect(spawn).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
}

it("kyoshi evaluate is an unknown command", async () => {
  await expect(kyoshi(root, ["evaluate", "001-first"])).rejects.toThrow("Unknown Kyoshi command: evaluate. Use inspect, lesson, setup, check, or no subcommand to open authoring.");
  expect(spawn).not.toHaveBeenCalled();
});

it("rejects a misspelled command instead of silently scaffolding", async () => {
  await expect(kyoshi(root, ["evalute"])).rejects.toThrow("Unknown Kyoshi command");
  expect(spawn).not.toHaveBeenCalled();
  expect(readAuthoringDraft(root).lessons).toEqual([]);
});

it("opening authoring registers the folder as a draft workspace, then opens the UI", async () => {
  const stateHome = join(home, ".dojofoo");
  // From a source checkout there is no bundled UI server, so the UI step ends the process
  const exit = vi.spyOn(process, "exit").mockImplementation(code => { throw new Error(`exit ${code}`); });
  const stderr = vi.spyOn(console, "error").mockImplementation(() => {});

  await expect(kyoshi(root, ["--style", "katas", "--no-portless", "--no-open"])).rejects.toThrow("exit 1");

  expect(stdout).toContain(`Kyoshi workspace ready in ${root}\n`);
  expect(listWorkspaces({ stateHome }).map(({ path, kind }) => ({ path: realpathSync(path), kind })))
    .toEqual([{ path: realpathSync(root), kind: "draft" }]);
  expect(stderr).toHaveBeenCalledWith("Could not locate the bundled dojo UI server.");
  expect(exit).toHaveBeenCalledWith(1);
});
