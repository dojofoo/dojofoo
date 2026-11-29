import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { track } from "../src/commands/track";
import { captureLog, outsideAnyAgent } from "./support";

// `dojofoo track`: the agent session the learner works in, recorded as a cassette under .dojo/cassettes.
let root: string;
let home: string;
let output: ReturnType<typeof captureLog>;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "dojo-track-"));
  // The agents keep their session logs in the user's home
  home = mkdtempSync(join(tmpdir(), "dojo-track-home-"));
  outsideAnyAgent();
  vi.stubEnv("HOME", home);
  output = captureLog();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
  rmSync(home, { recursive: true, force: true });
});

const cassette = () => {
  const directory = resolve(root, ".dojo/cassettes");
  const [file] = readdirSync(directory).filter(name => name.endsWith(".jsonl"));
  return JSON.parse(readFileSync(resolve(directory, file!), "utf8")) as unknown[];
};
function sessionLog(path: string, text = "Start kata") {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify({ type: "message", message: { role: "user", content: text } })}\n`);
}

it("records a Pi session log as a normalized cassette, without thinking or absent messages", () => {
  const source = resolve(root, "session.jsonl");
  writeFileSync(source, [
    { type: "session", id: "abc" },
    { type: "message", message: null },
    { type: "message" },
    { type: "message", message: { role: "user", content: [{ type: "text", text: "Start kata" }] } },
    { type: "message", message: { role: "assistant", content: [{ type: "thinking", thinking: "hidden" }, { type: "toolCall", name: "bash", arguments: { command: "dojo kata --start" } }] } },
    { type: "message", message: { role: "toolResult", content: [{ type: "text", text: "Kata scaffolded" }] } },
    { type: "message", message: { role: "user", content: "What does this mean?" } },
    { type: "message", message: { role: "assistant", content: [{ type: "text", text: "Let's use an example." }] } },
  ].map(event => JSON.stringify(event)).join("\n"));
  vi.stubEnv("PI_CODING_AGENT", "1");

  track(root, ["--source", source]);

  expect(output.text()).toContain("Recorded 5 entries from pi session session.");
  expect(output.text()).toContain(".dojo/cassettes/");
  expect(cassette()).toEqual([
    { role: "user", content: "Start kata" },
    { role: "assistant", content: [{ type: "toolCall", name: "bash", command: "dojo kata --start" }] },
    { role: "toolResult", content: "Kata scaffolded" },
    { role: "user", content: "What does this mean?" },
    { role: "assistant", content: "Let's use an example." },
  ]);
});

it("lists the recorded cassettes", () => {
  mkdirSync(resolve(root, ".dojo/cassettes"), { recursive: true });
  writeFileSync(resolve(root, ".dojo/cassettes/example.jsonl"), "[]\n");
  track(root, ["--list"]);
  expect(output.text()).toContain(".dojo/cassettes/example.jsonl");
});

// Without --source, the agent the CLI runs under and its session are what its environment names, read from its own folder
it.each([
  { case: "an OpenCode session into which a parent Codex thread ID leaked", environment: { OPENCODE: "1", OPENCODE_SESSION_ID: "opencode-1", CODEX_THREAD_ID: "codex-parent" },
    logs: [".opencode/sessions/opencode-1.jsonl", ".codex/sessions/codex-parent.jsonl"], recorded: "opencode session opencode-1" },
  { case: "an explicit DOJOFOO_SESSION_ID over the agent's own", environment: { DOJOFOO_SESSION_ID: "explicit-1", OPENCODE_SESSION_ID: "opencode-1" },
    logs: [".opencode/sessions/explicit-1.jsonl", ".opencode/sessions/opencode-1.jsonl"], recorded: "opencode session explicit-1" },
  { case: "a Claude Code session", environment: { CLAUDECODE: "1", CLAUDE_SESSION_ID: "claude-1" },
    logs: [".claude/projects/project/claude-1.jsonl", ".claude/projects/project/claude-0.jsonl"], recorded: "claude session claude-1" },
  { case: "a Pi session", environment: { PI_CODING_AGENT: "1", PI_SESSION_ID: "pi-1" },
    logs: [".pi/agent/sessions/pi-1.jsonl", ".pi/agent/sessions/pi-0.jsonl"], recorded: "pi session pi-1" },
  { case: "a Codex thread", environment: { CODEX_THREAD_ID: "codex-1" },
    logs: [".codex/sessions/codex-1.jsonl", ".codex/sessions/codex-0.jsonl"], recorded: "codex session codex-1" },
])("records $case", ({ environment, logs, recorded }) => {
  for (const [name, value] of Object.entries(environment)) vi.stubEnv(name, value);
  // The decoy is the newest log, so only the session ID can pick the right one
  logs.forEach((log, index) => {
    sessionLog(resolve(home, log), log);
    const time = new Date(Date.now() + index * 60_000);
    utimesSync(resolve(home, log), time, time);
  });

  track(root, []);

  expect(output.text()).toContain(`Recorded 1 entries from ${recorded}.`);
  expect(cassette()).toEqual([{ role: "user", content: logs[0] }]);
});

it("explains how to name the session log outside any known agent", () => {
  expect(() => track(root, [])).toThrow("Could not find an active agent session log. Set DOJOCHO_SESSION_LOG");
});
