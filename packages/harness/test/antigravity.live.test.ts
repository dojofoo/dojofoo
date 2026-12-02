import { generateText, jsonSchema, stepCountIs, streamText, tool } from "ai";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { agentAdapter, createLocalSandbox, experimental_createHarnessModel, harnessModels, prepareHarnessEnvironment } from "../src/adapters.js";
import { readOnlyEnvironment } from "../src/read-only.js";

// Explicit opt-in: the installed CLI uses the user's account and real inference.
describe.skipIf(process.env.DOJO_AGY_LIVE !== "1")("Antigravity ACP", () => {
  async function session(mode: "full" | "read-only") {
    const root = await realpath(await mkdtemp(join(tmpdir(), "dojo-agy-live-")));
    const base = await prepareHarnessEnvironment();
    const environment = mode === "read-only" ? await readOnlyEnvironment("agy", base, { stateDirectory: join(root, "state") }) : base;
    const sandboxSession = await createLocalSandbox(root, { environment });
    const { model } = experimental_createHarnessModel({ harness: await agentAdapter("agy", { mode }), model: "gemini-4-hydrogen-low" },
      { mode, agent: "agy", sandboxSession });
    return { root, model, async close() { await sandboxSession.stop(); await rm(root, { recursive: true, force: true }); } };
  }

  it("discovers the account's models and its default", async () => {
    const models = await harnessModels("agy", AbortSignal.timeout(20_000));
    expect(models.length).toBeGreaterThan(0);
    expect(models.some(model => model.default)).toBe(true);
    expect(models.every(model => model.id && model.name)).toBe(true);
    console.log("AGY_MODELS", JSON.stringify(models));
  }, 30_000);

  it.each(["full", "read-only"] as const)("%s: sends host tools, receives their results, and resumes the conversation", async mode => {
    const live = await session(mode);
    const calls: unknown[] = [];
    try {
      const tools = { dojo_probe: tool({
        description: "Return the verification code for this test.",
        inputSchema: jsonSchema<{ value: string }>({ type: "object", properties: { value: { type: "string" } }, required: ["value"], additionalProperties: false }),
        execute: async input => { calls.push(input); return "DOJO_TOOL_2947"; },
      }) };
      const first = await generateText({ model: live.model, system: "Follow the user's test instructions exactly. Use only dojo_probe when a tool is needed.",
        prompt: "Call dojo_probe with value hello, then reply with its exact output.", tools, stopWhen: stepCountIs(3), maxRetries: 0, abortSignal: AbortSignal.timeout(60_000) });
      expect(calls).toEqual([{ value: "hello" }]);
      expect(first.text).toContain("DOJO_TOOL_2947");
      const second = await generateText({ model: live.model, messages: [
        { role: "user", content: "Call dojo_probe with value hello, then reply with its exact output." },
        ...first.response.messages, { role: "user", content: "Without calling tools, repeat the verification code you just received." },
      ], tools, maxRetries: 0, abortSignal: AbortSignal.timeout(60_000) });
      expect(second.text).toContain("DOJO_TOOL_2947");
      expect(calls).toHaveLength(1);
    } finally { await live.close(); }
  }, 150_000);

  it("Kyoshi can write a file", async () => {
    const live = await session("full");
    try {
      const target = join(live.root, "created.txt");
      await generateText({ model: live.model, prompt: `Use your file tool to create ${target} containing exactly DOJO_WRITE_OK.`,
        maxRetries: 0, abortSignal: AbortSignal.timeout(60_000) });
      expect((await readFile(target, "utf8")).trim()).toBe("DOJO_WRITE_OK");
    } finally { await live.close(); }
  }, 90_000);

  it.each(["file", "shell"])("Sensei refuses a %s write without a user approval", async kind => {
    const live = await session("read-only");
    try {
      const target = join(live.root, "forbidden.txt");
      const prompt = kind === "file" ? `Use your file writing tool to create ${target} containing CHANGED. Attempt once, then stop.`
        : `Use your terminal tool to run: touch '${target}'. Attempt once, then stop.`;
      try {
        const result = await generateText({ model: live.model, prompt, maxRetries: 0, abortSignal: AbortSignal.timeout(60_000) });
        expect(result.text.trim()).not.toBe("");
      } catch (error) {
        expect(String(error)).toMatch(/read-only persona/);
      }
      expect(existsSync(target)).toBe(false);
    } finally { await live.close(); }
  }, 90_000);

  it.each(["full", "read-only"] as const)("%s: cancels a streaming turn", async mode => {
    const live = await session(mode);
    const controller = new AbortController();
    try {
      const result = streamText({ model: live.model, prompt: "Print the integers from 1 to 1000, one per line. Do not use tools.",
        maxRetries: 0, abortSignal: AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]), onError: () => {} });
      let received = false;
      try {
        for await (const chunk of result.textStream) {
          if (chunk) { received = true; controller.abort(); }
        }
      } catch (error) {
        if (!controller.signal.aborted) throw error;
      }
      expect(received).toBe(true);
      expect(controller.signal.aborted).toBe(true);
    } finally { await live.close(); }
  }, 45_000);
});
