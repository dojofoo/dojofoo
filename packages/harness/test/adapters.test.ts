import { claudeCode } from "@ai-sdk/harness-claude-code";
import { codex } from "@ai-sdk/harness-codex";
import { cursor } from "@ai-sdk/harness-cursor";
import { fx } from "@ai-sdk/harness-fx";
import { grokBuild } from "@ai-sdk/harness-grok-build";
import { openCode } from "@ai-sdk/harness-opencode";
import { pi } from "@ai-sdk/harness-pi";
import type { AgentId } from "@dojofoo/protocol";
import { generateText } from "ai";
import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it, vi } from "vitest";
import { startLoopbackModel } from "../experiments/model-provider/loopback-openai.mjs";
import { agentAdapter, createLocalSandbox, experimental_createHarnessModel } from "../src/adapters.ts";

describe("coding-agent adapters", () => {
  it("uses ACP for the installed Antigravity CLI", async () => {
    const root = await mkdtemp(join(tmpdir(), "dojo-agy-launch-"));
    try {
      await writeFile(join(root, "agy"), "#!/bin/sh\nexit 0\n", { mode: 0o700 });
      vi.stubEnv("PATH", `${root}${delimiter}${process.env.PATH}`);
      const harness = await agentAdapter("agy");
      expect(harness.harnessId).toBe("agy");
      expect(harness.supportsBuiltinToolApprovals).toBe(true);
      expect(harness.supportsBuiltinToolFiltering).toBe(false);
      const bootstrap = await harness.getBootstrap!({});
      expect(bootstrap.files?.find(file => file.path.endsWith("install.sh"))?.content).not.toContain("curl");
      expect(bootstrap.files?.find(file => file.path.endsWith("install.sh"))?.content).toContain(join(root, "agy"));
    } finally { vi.unstubAllEnvs(); await rm(root, { recursive: true, force: true }); }
  });

  it("runs Pi on the providers and models of the agent folder PI_CODING_AGENT_DIR names", async () => {
    const root = await realpath(await mkdtemp(join(tmpdir(), "dojo-adapters-pi-")));
    const endpoint = await startLoopbackModel({ responses: false });
    const sandboxSession = await createLocalSandbox(root, { environment: { HOME: join(root, "home"), PATH: process.env.PATH } });
    try {
      const agentDir = join(root, "agent");
      await mkdir(agentDir, { recursive: true });
      await mkdir(join(root, "home"), { recursive: true });
      await writeFile(join(agentDir, "models.json"), JSON.stringify({ providers: { fixture: {
        baseUrl: endpoint.baseURL, api: "openai-completions", apiKey: "fixture-only",
        models: [{ id: "offline", name: "Offline fixture", reasoning: false, input: ["text"],
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, contextWindow: 8192, maxTokens: 512 }],
      } } }));
      const harness = await agentAdapter("pi", { environment: { PI_CODING_AGENT_DIR: agentDir } });
      const { model } = experimental_createHarnessModel({ harness, model: "fixture/offline", permissionMode: "allow-all" }, { mode: "full", sandboxSession });
      const result = await generateText({ model, prompt: "Introduce the lesson." });
      expect(result.text).toBe("Ready to teach.");
      expect(endpoint.requestedModels).toEqual(["offline"]);
    } finally {
      await sandboxSession.stop();
      await endpoint.close();
      await rm(root, { recursive: true, force: true });
    }
  }, 60_000);

  it("read-only adapters are cached apart from full ones", async () => {
    const full = await agentAdapter("opencode", { mode: "full" });
    const readOnly = await agentAdapter("opencode", { mode: "read-only" });
    expect(readOnly).not.toBe(full);
    expect(await agentAdapter("opencode", { mode: "read-only" })).toBe(readOnly);
    expect(await agentAdapter("opencode")).toBe(full);
  });

  it.each([
    ["claude", claudeCode],
    ["codex", codex],
    ["cursor", cursor],
    ["fx", fx],
    ["grok", grokBuild],
    ["pi", pi],
  ] as const)("uses the official %s adapter contract", async (name, adapter) => {
    const selected = await agentAdapter(name);
    expect(selected.harnessId).toBe(adapter.harnessId);
    expect(selected.specificationVersion).toBe(adapter.specificationVersion);
    expect(Object.keys(selected)).toEqual(Object.keys(adapter));
  });

  it("returns the same OpenCode adapter on every call", async () => {
    const selected = await agentAdapter("opencode");
    expect(selected.harnessId).toBe(openCode.harnessId);
    expect(Object.keys(selected)).toEqual(Object.keys(openCode));
    expect(await agentAdapter("opencode")).toBe(selected);
  });

  it("launches the installed Cursor CLI in the user's home, without copying credentials or running Cursor's installer", async () => {
    // Preparing the launcher starts no CLI and no model turn; the executable is found on PATH, as discovery finds it
    const root = await realpath(await mkdtemp(join(tmpdir(), "dojo-cursor-launch-")));
    try {
      const folder = join(root, "Cursor Agent");
      const installed = join(folder, "cursor-agent");
      await mkdir(folder);
      await writeFile(installed, '#!/bin/sh\nprintf "%s\\n%s" "$HOME" "$1"\n', { mode: 0o700 });
      vi.stubEnv("PATH", `${folder}${delimiter}${process.env.PATH}`);
      const bootstrap = await (await agentAdapter("cursor")).getBootstrap!({});
      const agent = bootstrap.files?.find(item => item.path.endsWith("home/.local/bin/agent"));
      expect(agent?.content).toContain(installed);
      expect(bootstrap.commands?.some(item => item.command === "chmod 700 home/.local/bin/agent")).toBe(true);
      expect(bootstrap.commands?.some(item => item.command === "bash install.sh")).toBe(false);
      expect(bootstrap.files?.some(item => item.path.endsWith("install.sh"))).toBe(false);
      const launcher = join(root, "launcher");
      await writeFile(launcher, agent!.content);
      await chmod(launcher, 0o700);
      const { stdout } = await promisify(execFile)(launcher, ["argument with spaces"], { env: { ...process.env, HOME: join(root, "private-home") } });
      expect(stdout).toBe(`${homedir()}\nargument with spaces`);
    } finally {
      vi.unstubAllEnvs();
      await rm(root, { recursive: true, force: true });
    }
  });

  it.each(["unknown", "constructor", "__proto__", "toString"])(
    "rejects %s rather than silently switching agents",
    async (name) => {
      await expect(agentAdapter(name as AgentId)).rejects.toThrow(`Unsupported coding agent: ${name}`);
    },
  );
});
