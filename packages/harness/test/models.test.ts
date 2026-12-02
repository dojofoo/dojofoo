import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { acpModels, configuredHarnessEffort, configuredHarnessModel, harnessModels } from "../src/adapters.ts";

// Model discovery as the UI server and the agents package call it: harnessModels(agent, signal),
// configuredHarnessModel(agent) and configuredHarnessEffort(agent, model). The agents' CLIs are stand-ins found
// where the real ones are (PATH, CODEX_PATH, OPENCODE_BIN, PI_CODING_AGENT_DIR, the adapter's OpenCode under HOME).
const folders: string[] = [];
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await Promise.all(folders.splice(0).map(folder => rm(folder, { recursive: true, force: true })));
});

/** A private HOME, and a CODEX_HOME in it, so no test reads the user's own configuration */
async function home() {
  const directory = await realpath(await mkdtemp(join(tmpdir(), "dojo-models-")));
  folders.push(directory);
  vi.stubEnv("HOME", directory);
  vi.stubEnv("CODEX_HOME", join(directory, ".codex"));
  for (const name of ["CODEX_PATH", "OPENCODE_BIN", "PI_CODING_AGENT_DIR"]) vi.stubEnv(name, undefined);
  return directory;
}

/** An executable stand-in CLI */
async function cli(path: string, source: string) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `#!${process.execPath}\n${source}`, { mode: 0o755 });
  return path;
}

/** Puts a stand-in CLI first on PATH */
async function onPath(directory: string, command: string, source: string) {
  const bin = join(directory, "bin");
  vi.stubEnv("PATH", `${bin}${delimiter}${process.env.PATH}`);
  return cli(join(bin, command), source);
}

/** Never expires: Pi's model runtime answers an expired signal with no models rather than an error, and under load the cold
 *  import of Pi alone can outlast a short timeout. Each discovery bounds its own CLI; the test timeout bounds the rest. */
const signal = () => new AbortController().signal;

it("lists Antigravity's ACP models, preserving the selected model and closing the probe", async () => {
  const directory = await home();
  const log = join(directory, "acp.log");
  await onPath(directory, "agy", acpAgent(log, JSON.stringify({
    sessionId: "probe",
    models: { currentModelId: "hydrogen-low", availableModels: [
      { modelId: "hydrogen-high", name: "Hydrogen (High)" },
      { modelId: "hydrogen-low", name: "Hydrogen (Low)" },
    ] },
  }), true));
  expect(await harnessModels("agy", signal())).toEqual([
    { id: "hydrogen-high", name: "Hydrogen (High)", efforts: [] },
    { id: "hydrogen-low", name: "Hydrogen (Low)", efforts: [], default: true },
  ]);
  expect(await readFile(log, "utf8")).toContain("session/close");
});

/** A Codex app-server answering model/list with `response` (an expression over `request`) */
const codexServer = (response: string) => `
const { createInterface } = require("node:readline");
createInterface({ input: process.stdin }).on("line", line => {
  const request = JSON.parse(line);
  if (!("id" in request)) return;
  const result = request.method === "initialize" ? {} : (${response});
  process.stdout.write(JSON.stringify({ id: request.id, result }) + "\\n");
});
`;
const codexCatalog = codexServer(`request.method !== "model/list" ? null : request.params.cursor ? {
  data: [{ model: "second", displayName: "Second", supportedReasoningEfforts: [] }], nextCursor: null
} : {
  data: [{ model: "first", displayName: "First", supportedReasoningEfforts: [{ reasoningEffort: "high" }], defaultReasoningEffort: "high", isDefault: true }], nextCursor: "page2"
}`);

/** OpenCode 1.18: `models` lists ids, `models --verbose` adds each model's details, `serve` answers /config/providers */
const verboseOpenCode = `opencode/big-pickle
${JSON.stringify({ id: "big-pickle", providerID: "opencode", name: "Big Pickle", release_date: "2025-10-17", variants: {} }, null, 2)}
deepseek/deepseek-v4-pro
${JSON.stringify({ id: "deepseek-v4-pro", providerID: "deepseek", name: "DeepSeek V4 Pro", release_date: "2026-08-01", variants: { low: {}, high: {}, max: {} } }, null, 2)}
`;
const openCode = (catalog = { plain: "zai/glm-5.3\ndeepseek/v4\nzai/glm-5.3\n", verbose: verboseOpenCode }) => `
const args = process.argv.slice(2);
if (args[0] === "serve") {
  const port = Number(args[args.indexOf("--port") + 1]);
  require("node:http").createServer((request, response) => response.end(JSON.stringify({
    providers: [{ id: "deepseek" }, { id: "opencode" }], default: { deepseek: "deepseek-v4-pro", opencode: "big-pickle" } }))).listen(port, "127.0.0.1");
} else process.stdout.write(args.includes("--verbose") ? ${JSON.stringify(catalog.verbose)} : ${JSON.stringify(catalog.plain)});
`;
/** Where the OpenCode adapter installs the copy Sensei runs */
const bundledOpenCode = (directory: string) => join(directory, ".ai-sdk-harness/.harness-bootstrap/opencode/node_modules/.bin/opencode");

/** An ACP agent: answers initialize and session/new with `session`, logs its pid and every method, and may advertise session/close and delete */
const acpAgent = (log: string, session: string, close = false) => `
const { appendFileSync } = require("node:fs");
appendFileSync(${JSON.stringify(log)}, "pid " + process.pid + "\\n");
process.stdout.write(JSON.stringify({ jsonrpc: "2.0", method: "session/update", params: {} }) + "\\n");
require("node:readline").createInterface({ input: process.stdin }).on("line", line => {
  const request = JSON.parse(line);
  appendFileSync(${JSON.stringify(log)}, request.method + "\\n");
  if (!("id" in request)) return;
  const result = request.method === "initialize" ? { protocolVersion: 1, agentCapabilities: ${close ? "{ sessionCapabilities: { close: {}, delete: {} } }" : "{}"} }
    : request.method === "session/new" ? ${session} : {};
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: request.id, result }) + "\\n");
});
`;
const cursorSession = `{ sessionId: "s1", configOptions: [{ id: "mode", type: "select", options: [{ value: "ask", name: "Ask" }] },
  { id: "model", type: "select", category: "model", currentValue: "auto", options: [{ value: "auto", name: "Auto" },
    { name: "Frontier", options: [{ value: "gpt-5.5", name: "GPT-5.5" }, { value: "auto", name: "Auto again" }] }] }] }`;
const grokSession = `{ sessionId: "s1", models: { currentModelId: "fixture-first", availableModels: [{ modelId: "fixture-first", name: "Fixture first" }, { modelId: "fixture-second", name: "Fixture second" }] } }`;

/** A Pi agent folder (PI_CODING_AGENT_DIR) with two custom models; discovery must stay offline */
const piModel = (id: string, name: string, reasoning: boolean) => ({ id, name, reasoning, input: ["text"],
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, contextWindow: 8192, maxTokens: 512 });
async function piAgent(directory: string, files: Record<string, unknown>) {
  const agentDir = join(directory, "pi-agent");
  await mkdir(agentDir, { recursive: true });
  for (const [name, content] of Object.entries(files)) await writeFile(join(agentDir, name), typeof content === "string" ? content : JSON.stringify(content));
  vi.stubEnv("PI_CODING_AGENT_DIR", agentDir);
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("Model discovery must remain offline"); }));
  return agentDir;
}
const piCustom = { providers: { custom: { baseUrl: "http://127.0.0.1:1/v1", api: "openai-completions", apiKey: "private",
  models: [piModel("reasoner", "Local reasoner", true), piModel("plain", "Plain", false)] } } };

describe("an agent's models", { timeout: 30_000 }, () => {
  it.each([
    ["FX from its CLI, without duplicates, starting on the first", "fx", async (directory: string) => {
      await onPath(directory, "fx", `process.stdout.write(JSON.stringify({ kind: "models", ids: ["gpt-6-sol", "gpt-6-luna", "gpt-6-sol"] }))`);
    }, [{ id: "gpt-6-sol", name: "gpt-6-sol", efforts: [], default: true }, { id: "gpt-6-luna", name: "gpt-6-luna", efforts: [] }]],
    ["Codex from its app-server catalog across pages, with its efforts, its configured model the default", "codex", async (directory: string) => {
      vi.stubEnv("CODEX_PATH", await cli(join(directory, "codex"), codexCatalog));
      await mkdir(join(directory, ".codex"));
      await writeFile(join(directory, ".codex/config.toml"), `model = "second" # native choice\n[profiles.other]\nmodel = "first"\n`);
    }, [{ id: "first", name: "First", efforts: ["high"], defaultEffort: "high" }, { id: "second", name: "Second", efforts: [], defaultEffort: undefined, default: true }]],
    ["Codex's own default when nothing is configured", "codex", async (directory: string) => {
      vi.stubEnv("CODEX_PATH", await cli(join(directory, "codex"), codexCatalog));
    }, [{ id: "first", name: "First", efforts: ["high"], defaultEffort: "high", default: true }, { id: "second", name: "Second", efforts: [], defaultEffort: undefined }]],
    ["OpenCode from the adapter's own copy, with names and reasoning variants, on the model its server picks", "opencode", async (directory: string) => {
      await cli(bundledOpenCode(directory), openCode());
    }, [{ id: "opencode/big-pickle", name: "Big Pickle", description: "opencode", efforts: [] },
      { id: "deepseek/deepseek-v4-pro", name: "DeepSeek V4 Pro", description: "deepseek", efforts: ["low", "high", "max"], default: true }]],
    ["OpenCode from the user's own CLI before the adapter installed its copy: ids only", "opencode", async (directory: string) => {
      await onPath(directory, "opencode", openCode());
    }, [{ id: "zai/glm-5.3", name: "zai/glm-5.3", efforts: [] }, { id: "deepseek/v4", name: "deepseek/v4", efforts: [] }]],
    ["Cursor from an ACP probe's model select", "cursor", async (directory: string) => {
      await onPath(directory, "cursor-agent", acpAgent(join(directory, "log"), cursorSession));
    }, [{ id: "auto", name: "Auto", efforts: [] }, { id: "gpt-5.5", name: "GPT-5.5", efforts: [] }]],
    ["Grok from an ACP probe's session models", "grok", async (directory: string) => {
      await onPath(directory, "grok", acpAgent(join(directory, "log"), grokSession));
    }, [{ id: "fixture-first", name: "Fixture first", efforts: [] }, { id: "fixture-second", name: "Fixture second", efforts: [] }]],
    ["Pi's custom models with Pi's own effort levels, on the user's default model", "pi", async (directory: string) => {
      await piAgent(directory, { "auth.json": {}, "models.json": piCustom, "settings.json": { defaultProvider: "custom", defaultModel: "plain" } });
    }, [{ id: "custom/reasoner", name: "Local reasoner", description: "custom", efforts: ["off", "minimal", "low", "medium", "high"] },
      { id: "custom/plain", name: "Plain", description: "custom", efforts: ["off"], default: true }]],
    ["Pi on the first model when the user has no default", "pi", async (directory: string) => {
      await piAgent(directory, { "auth.json": {}, "models.json": piCustom });
    }, [{ id: "custom/reasoner", name: "Local reasoner", description: "custom", efforts: ["off", "minimal", "low", "medium", "high"], default: true },
      { id: "custom/plain", name: "Plain", description: "custom", efforts: ["off"] }]],
  ] as const)("lists %s", async (_name, agent, prepare, expected) => {
    await prepare(await home());
    expect(await harnessModels(agent, signal())).toEqual(expected);
  });

  it.each([
    ["FX's CLI prints anything but its JSON list", "fx", async (directory: string) => {
      await onPath(directory, "fx", `process.stdout.write("Error: not signed in")`);
    }, "FX returned an invalid model catalog"],
    ["Codex answers model/list with no data", "codex", async (directory: string) => {
      vi.stubEnv("CODEX_PATH", await cli(join(directory, "codex"), codexServer("{}")));
    }, "Codex returned an invalid model catalog"],
    ["Codex repeats its catalog cursor", "codex", async (directory: string) => {
      vi.stubEnv("CODEX_PATH", await cli(join(directory, "codex"), codexServer("{ data: [], nextCursor: 'same' }")));
    }, "Codex repeated its model catalog cursor"],
    ["Codex can't start", "codex", async (directory: string) => {
      // Not an executable, so discovery falls back to `codex` on a PATH that has none
      vi.stubEnv("CODEX_PATH", join(directory, "missing/codex"));
      vi.stubEnv("PATH", join(directory, "empty"));
    }, "ENOENT"],
    ["OpenCode prints anything but provider/model lines", "opencode", async (directory: string) => {
      await cli(bundledOpenCode(directory), openCode({ plain: "Error: authentication failed\n", verbose: "Error: authentication failed\n" }));
    }, "OpenCode returned an invalid model catalog"],
    ["Pi's models.json is invalid", "pi", async (directory: string) => {
      await piAgent(directory, { "models.json": { providers: { broken: { models: "not-a-list" } } } });
    }, "Invalid models.json schema"],
  ] as const)("fails rather than listing an empty dropdown when %s", async (_name, agent, prepare, message) => {
    await prepare(await home());
    await expect(harnessModels(agent, signal())).rejects.toThrow(message);
  });

  it("cancels an unresponsive catalog without waiting for a model turn", async () => {
    const directory = await home();
    vi.stubEnv("CODEX_PATH", await cli(join(directory, "codex"), "setInterval(() => {}, 1000);"));
    await expect(harnessModels("codex", AbortSignal.timeout(50))).rejects.toThrow("cancelled");
  });

  it("an ACP probe closes and deletes its session when the agent can, and always stops the agent", async () => {
    // So the probe leaves no session in the agent's history (open risk 3)
    for (const close of [true, false]) {
      const directory = await home();
      const log = join(directory, "log");
      await onPath(directory, "grok", acpAgent(log, "{ sessionId: 's1', models: { availableModels: [] } }", close));
      await harnessModels("grok", signal());
      const [pid, ...methods] = (await readFile(log, "utf8")).trim().split("\n");
      expect(methods).toEqual(["initialize", "session/new", ...(close ? ["session/close", "session/delete"] : [])]);
      const alive = () => { try { process.kill(Number(pid!.slice(4)), 0); return true; } catch { return false; } };
      await vi.waitFor(() => expect(alive()).toBe(false), { timeout: 5000 });
    }
  });

  it("lists Pi's models a turn can't run with what to do, starts on one that can, and never shows or changes a credential", async () => {
    const directory = await home();
    const now = Date.now();
    const auth = {
      zai: { type: "api_key", key: "private" },
      "openai-codex": { type: "oauth", access: "private", refresh: "private", expires: now - 86_400_000 },
      // Pi renews a login five minutes before it ends, which a read-only turn can't
      "github-copilot": { type: "oauth", access: "private", refresh: "private", expires: now + 60_000 },
    };
    const agentDir = await piAgent(directory, { "auth.json": auth, "models.json": piCustom, "settings.json": { defaultProvider: "openai-codex", defaultModel: "gpt-5.5" } });
    const choices = await harnessModels("pi", signal());
    const byProvider = (provider: string) => choices.filter(choice => choice.id.startsWith(`${provider}/`));
    expect(new Set(choices.map(choice => choice.id.split("/")[0]))).toEqual(new Set(["custom", "zai", "openai-codex", "github-copilot"]));
    expect(byProvider("zai").length).toBeGreaterThan(0);
    for (const choice of byProvider("zai")) expect(choice).not.toHaveProperty("unavailable");
    expect(byProvider("openai-codex").length).toBeGreaterThan(0);
    for (const choice of byProvider("openai-codex")) expect(choice).toMatchObject({ unavailable: "Sign in to OpenAI Codex (legacy) again", signIn: "openai-codex" });
    expect(byProvider("github-copilot").length).toBeGreaterThan(0);
    for (const choice of byProvider("github-copilot")) expect(choice).toMatchObject({ unavailable: "Sign in to GitHub Copilot again", signIn: "github-copilot" });
    // The user's default can't run, so the first model that can is the default
    expect(choices.filter(choice => choice.default)).toEqual([choices.find(choice => !choice.unavailable)]);
    expect(JSON.stringify(choices)).not.toContain("private");
    expect(fetch).not.toHaveBeenCalled();
    expect(JSON.parse(await readFile(join(agentDir, "auth.json"), "utf8"))).toEqual(auth);
    expect(JSON.parse(await readFile(join(agentDir, "models.json"), "utf8"))).toEqual(piCustom);
  });

  // Discovery also looks in /opt/homebrew/bin and /usr/local/bin, which a test can't empty
  it.skipIf(["/opt/homebrew/bin/fx", "/usr/local/bin/fx"].some(path => existsSync(path)))("lists no models for an agent whose CLI isn't installed", async () => {
    const directory = await home();
    vi.stubEnv("PATH", join(directory, "empty"));
    expect(await harnessModels("fx", signal())).toEqual([]);
  });

  it("lists no models from an ACP probe whose CLI is missing", async () => {
    expect(await acpModels("cursor", signal(), { executable: join(await home(), "missing/cursor-agent") })).toEqual([]);
  });
});

describe("the model and effort a new conversation starts on", { timeout: 30_000 }, () => {
  it("Codex's configured model and effort, never a nested profile's", async () => {
    const directory = await home();
    expect(await configuredHarnessModel("codex")).toBeUndefined();
    expect(await configuredHarnessEffort("codex", "gpt-6.1-sol")).toBeUndefined();
    await mkdir(join(directory, ".codex"));
    await writeFile(join(directory, ".codex/config.toml"),
      `model = 'gpt-6.1-sol' # native choice\nmodel_reasoning_effort = "medium"\n[profiles.other]\nmodel = "other-model"\nmodel_reasoning_effort = "high"\n`);
    expect(await configuredHarnessModel("codex")).toBe("gpt-6.1-sol");
    expect(await configuredHarnessEffort("codex", "gpt-6.1-sol")).toBe("medium");
    expect(await configuredHarnessModel("claude")).toBeUndefined();
    expect(await configuredHarnessEffort("opencode", "deepseek/deepseek-v4-pro")).toBeUndefined();
  });

  it("Pi's default thinking level, while the model takes it", async () => {
    const directory = await home();
    await piAgent(directory, { "auth.json": {}, "models.json": piCustom, "settings.json": { defaultThinkingLevel: "high" } });
    expect(await configuredHarnessEffort("pi", "custom/reasoner")).toBe("high");
    expect(await configuredHarnessEffort("pi", "custom/plain")).toBeUndefined();
    expect(await configuredHarnessEffort("pi", undefined)).toBeUndefined();
  });

  it("FX's first listed model, and libfx's own default when its CLI lists none or fails", async () => {
    for (const [output, expected] of [
      [JSON.stringify({ kind: "models", ids: ["gpt-6.1-sol", "gpt-6-luna"] }), "gpt-6.1-sol"],
      [JSON.stringify({ kind: "models", ids: [] }), undefined],
      ["Error: not signed in", undefined],
    ] as const) {
      await onPath(await home(), "fx", `process.stdout.write(${JSON.stringify(output)})`);
      expect(await configuredHarnessModel("fx")).toBe(expected);
    }
  });

  it("OpenCode's own pick, and none when OpenCode exits before it serves", async () => {
    await cli(bundledOpenCode(await home()), openCode());
    expect(await configuredHarnessModel("opencode")).toBe("deepseek/deepseek-v4-pro");
    await cli(bundledOpenCode(await home()), "process.exit(1);");
    expect(await configuredHarnessModel("opencode")).toBeUndefined();
  });
});
