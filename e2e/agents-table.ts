const MODEL = "gpt-oss-120b";

export interface AgentRow {
  agent: "claude" | "opencode" | "codex" | "pi" | "agy";
  /** Variables whose presence makes `install` detect this agent; agy has none, so it is chosen with --agent. */
  envVars: readonly string[];
  /** The install command that sets this agent up, and what it says when it is done. */
  install: string;
  ready: string;
  /** Where the agent reads the dojo and kata commands; null when it reads the canonical .agents/commands itself. */
  commandsDir: string | null;
  /** The agent settings file install writes, if any. */
  settings: string | null;
  /** Runs the agent headless on a prompt, for the opt-in bootstrap suite; null when the container can't run it. */
  headless: ((prompt: string) => string) | null;
}

/** Every variable that makes `install` detect an agent, unset before a scenario so only its own are present. */
export const AGENT_ENV_VARS = ["CLAUDECODE", "OPENCODE", "CODEX_THREAD_ID", "PI_CODING_AGENT"] as const;

export const AGENTS_TABLE: readonly AgentRow[] = [
  {
    agent: "claude",
    envVars: ["CLAUDECODE"],
    install: "install",
    ready: "Dojo ready (detected from env: claude).",
    commandsDir: ".claude/commands",
    settings: ".claude/settings.json",
    headless: null,
  },
  {
    agent: "opencode",
    envVars: ["OPENCODE"],
    install: "install",
    ready: "Dojo ready (detected from env: opencode).",
    commandsDir: ".opencode/commands",
    settings: null,
    headless: (prompt) => `opencode run ${JSON.stringify(prompt)}`,
  },
  {
    agent: "codex",
    envVars: ["CODEX_THREAD_ID"],
    install: "install",
    ready: "Dojo ready (detected from env: codex).",
    commandsDir: ".codex/commands",
    settings: null,
    headless: (prompt) => `codex exec --skip-git-repo-check --dangerously-bypass-approvals-and-sandbox ${JSON.stringify(prompt)} < /dev/null`,
  },
  {
    agent: "pi",
    envVars: ["PI_CODING_AGENT"],
    install: "install",
    ready: "Dojo ready (detected from env: pi).",
    commandsDir: ".pi/prompts",
    settings: null,
    headless: (prompt) => `pi --provider cerebras --model "cerebras/${MODEL}" --thinking low --no-skills --no-extensions --no-context-files --no-prompt-templates -p ${JSON.stringify(prompt)}`,
  },
  {
    agent: "agy",
    envVars: [],
    install: "install --agent agy",
    ready: "Dojo ready.",
    commandsDir: null,
    settings: null,
    headless: null,
  },
];

/** A top-level field of the workspace's .dojo/config.yaml, in the flow or block style the CLI writes. */
export function yamlField(yaml: string, key: string): string | null {
  const match = yaml.match(new RegExp(`(?:^|[{,\\s])${key}:[ \\t]*("(?:[^"\\\\]|\\\\.)*"|[^,}\\n]*)`, "m"));
  if (!match) return null;
  const value = match[1]!.trim();
  if (value === "" || value === "null" || value === "~") return null;
  return value.startsWith("\"") ? JSON.parse(value) as string : value;
}
