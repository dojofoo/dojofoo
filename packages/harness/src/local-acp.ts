import { createACP, type ACPResolveHostToolCall } from "@ai-sdk/harness-acp";
import { resolveAgentExecutable } from "@dojofoo/config/agent-installations";
import { agentRow } from "@dojofoo/protocol";
import { homedir } from "node:os";

const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;

/** Bind the standard ACP harness bridge to an already installed local executable. */
export function createLocalACP(settings: Omit<Parameters<typeof createACP<{}, undefined>>[0], "source" | "executable"> & {
  executable: string;
  home?: string;
  homeEnvironment?: string;
}): ReturnType<typeof createACP<{}, undefined>> {
  const { executable, home = homedir(), homeEnvironment, ...profile } = settings;
  if (!executable.startsWith("/") || executable.includes("\n")) throw new Error("ACP requires an absolute executable path.");
  if (homeEnvironment && !/^[A-Z_][A-Z_0-9]*$/u.test(homeEnvironment)) throw new Error("Invalid ACP home environment variable.");
  const override = homeEnvironment ? `if [ -n "\${${homeEnvironment}:-}" ]; then export HOME="$${homeEnvironment}"; fi\n` : "";
  const launcher = `#!/bin/sh\nexport HOME=${quote(home)}\n${override}exec ${quote(executable)} "$@"\n`;
  return createACP<{}, undefined>({
    ...profile,
    executable: "local-agent",
    source: { type: "install-command", command: `printf %s ${quote(launcher)} > "$HOME/.local/bin/local-agent"\nchmod 700 "$HOME/.local/bin/local-agent"` },
    port: 0,
    auth: {},
  });
}

/** Match only host tools present in this turn's catalog. */
export const resolveACPHostTool: ACPResolveHostToolCall = ({ toolCall, toolNames, serverName }) => {
  const name = toolCall.name ?? toolCall.title;
  const toolName = toolNames.find(tool => name === tool || name === `mcp_${serverName}_${tool}` || name === `mcp__${serverName}__${tool}`);
  const input = toolCall.rawInput;
  return toolName && input && typeof input === "object" && !Array.isArray(input)
    ? { toolName, input: Object.fromEntries(Object.entries(input).filter(([key]) => key !== "toolSummary")) } : undefined;
};

export function createAntigravity(): ReturnType<typeof createLocalACP> {
  const executable = resolveAgentExecutable("agy");
  if (!executable) throw new Error("Antigravity CLI is not installed. Install agy and sign in first.");
  return createLocalACP({
    harnessId: "agy", executable, homeEnvironment: "DOJO_AGY_HOME",
    args: [...agentRow("agy").acp!.args, "--include-default-customizations=false"],
    forwardEnv: ["DOJO_AGY_HOME"],
    modelMapping: { type: "session-model", path: "modelId" },
    instructionMapping: { type: "session-meta", path: ["antigravity", "systemPrompt", "append"] },
    resolveHostToolCall: resolveACPHostTool,
    isMcpToolCall: call => (call.name ?? call.title).includes("__"),
  });
}
