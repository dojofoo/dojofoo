import { vi } from "vitest";

/** The variables by which the CLI recognises the coding agent it runs under and finds that agent's session log. */
const AGENT_ENVIRONMENT = [
  "CLAUDECODE", "CLAUDE_SESSION_ID", "CLAUDE_CONVERSATION_ID", "OPENCODE", "OPENCODE_SESSION_ID", "CODEX_THREAD_ID",
  "CODEX_SESSION_ID", "PI_CODING_AGENT", "PI_SESSION_ID", "PI_THREAD_ID", "DOJOFOO_SESSION_ID",
  "DOJOCHO_SESSION_LOG", "DOJO_SESSION_LOG", "SESSION_LOG",
];

/** As outside any coding agent: a test run inside one neither configures that agent nor records its transcripts. */
export function outsideAnyAgent(): void {
  for (const name of AGENT_ENVIRONMENT) vi.stubEnv(name, undefined);
}

/** What the command prints with console.log, one call per line. */
export function captureLog(): { text: () => string } {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  return { text: () => log.mock.calls.map(call => call.join(" ")).join("\n") };
}
