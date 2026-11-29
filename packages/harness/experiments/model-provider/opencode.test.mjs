import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { Readable } from "node:stream";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { HarnessAgent } from "@ai-sdk/harness/agent";
import { jsonSchema } from "ai";
import { experimental_createHarnessModel } from "@dojofoo/harness/adapters";
import { Client } from "@dojofoo/harness/client";
import { createDevelopmentServer } from "@dojofoo/harness/server";
import { createRuntime } from "./opencode-runtime.fixture.mjs";
import { startLoopbackModel } from "./loopback-openai.mjs";

// The real OpenCode CLI through its official adapter; only inference is the loopback fixture.
// OpenCode runs in a local sandbox; do not wait on an installed Docker CLI when a host closes.
process.env.EVE_DOCKER_PATH ??= join(process.cwd(), "no-docker");

async function runWorker(input) {
  const child = spawn(process.execPath, [fileURLToPath(new URL("./opencode-recovery-worker.mjs", import.meta.url))], { stdio: "pipe" });
  const closed = once(child, "close");
  child.stdin.end(JSON.stringify(input));
  const [stdout, stderr, [code]] = await Promise.all([
    new Response(Readable.toWeb(child.stdout)).text(), new Response(Readable.toWeb(child.stderr)).text(), closed,
  ]);
  assert.equal(code, 0, stderr);
  return JSON.parse(stdout);
}

// "process" resumes through the provider in a new process each turn; "eve" through a new provider in this one
for (const backend of ["official", "process", "eve", "eve-tools", "eve-native"]) test(`OpenCode runs and resumes native history through ${backend}`, { timeout: 120000 }, async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "dojo-opencode-startup-")));
  const home = join(root, "home");
  await mkdir(home);
  const evidence = `NATIVE_FILE_EVIDENCE_${root.split("/").at(-1)}`;
  await mkdir(join(root, "course"));
  const lessonFile = join(root, "course", "lesson.txt");
  await writeFile(lessonFile, evidence);
  const endpoint = await startLoopbackModel({ toolRequest: backend === "eve-tools"
    ? { name: "lesson_context", input: {} }
    : backend === "eve-native" ? { name: "read", input: { filePath: lessonFile } } : undefined });
  const { sandboxSession, runtime } = await createRuntime(root, endpoint.baseURL);
  try {
    if (backend.startsWith("eve")) {
      const eveRoot = new URL("./", import.meta.resolve("@dojofoo/harness/eve/package.json"));
      const { createToolLoopHarness } = await import(new URL("dist/src/harness/tool-loop.js", eveRoot));
      const definition = { name: "lesson_context", description: "Read the current lesson context", inputSchema: { type: "object", properties: {}, additionalProperties: false } };
      let executions = 0;
      const tools = backend === "eve-tools" ? new Map([[definition.name, {
        ...definition, inputSchema: jsonSchema(definition.inputSchema),
        execute: async () => { executions++; return "LESSON_CONTEXT_EVIDENCE"; },
      }]]) : new Map();
      let session = {
        agent: { modelReference: { id: "local-opencode" }, system: "Teach one concept at a time.", tools: tools.size ? [definition] : [] },
        compaction: { recentWindowSize: 10, threshold: 100000 },
        continuationToken: "native-eve-test", sessionId: "native-eve-test", history: [],
      };
      for (const message of ["Introduce the lesson.", "Continue the lesson."]) {
        const { model } = experimental_createHarnessModel(runtime, { mode: "full", sandboxSession });
        let step = createToolLoopHarness({ mode: "conversation", resolveModel: async () => model, tools });
        let output;
        for (let index = 0; step && index < 5; index++) {
          const result = await step(JSON.parse(JSON.stringify(session)), index === 0 ? { message } : undefined);
          session = result.session;
          if (result.settledTurn) output = result.settledTurn.output;
          step = typeof result.next === "function" ? result.next : null;
        }
        assert.equal(step, null);
        assert.equal(output, "Ready to teach.");
      }
      assert.match(JSON.stringify(session.history), /Introduce the lesson\./);
      assert.match(JSON.stringify(session.history), /Continue the lesson\./);
      if (backend === "eve-tools") {
        assert.equal(executions, 1);
        assert.equal(endpoint.requestedTools.length, 1);
        assert.ok(endpoint.requests.some(request => JSON.stringify(request).includes("LESSON_CONTEXT_EVIDENCE")));
      }
      if (backend === "eve-native") {
        assert.equal(executions, 0, "Eve must not execute the harness's native file tool");
        assert.deepEqual(endpoint.requestedTools, ["read"]);
        const nativeResults = endpoint.requests.flatMap(request => request.input ?? [])
          .filter(item => item.type === "function_call_output" && item.output?.includes(evidence));
        assert.ok(nativeResults.length > 0, `Real file contents must reach the native model: ${JSON.stringify(endpoint.requests.flatMap(request => request.input ?? []).filter(item => item.type === "function_call_output"))}`);
        assert.match(JSON.stringify(session.history), /NATIVE_FILE_EVIDENCE_/);
      }
    } else if (backend === "process") {
      const generate = messages => runWorker({ root, baseURL: endpoint.baseURL, messages });
      const first = await generate([{ role: "user", content: "Introduce the lesson." }]);
      assert.equal(first.text, "Ready to teach.");
      const history = JSON.parse(JSON.stringify(first.messages));
      const second = await generate([...history, { role: "user", content: "Continue the lesson." }]);
      assert.equal(second.text, "Ready to teach.");
      assert.notEqual(first.pid, second.pid);
      assert.notEqual(first.pid, process.pid);
      assert.notEqual(second.pid, process.pid);
      const sessionId = messages => messages.flatMap(message => Array.isArray(message.content) ? message.content : [])
        .map(part => part.providerOptions?.harness?.sessionId).find(Boolean);
      assert.ok(sessionId(history));
      assert.equal(sessionId(second.messages), sessionId(history));
    } else {
      const agent = new HarnessAgent(runtime);
      const session = await agent.createSession({ sandboxSession, abortSignal: AbortSignal.timeout(90000) });
      assert.ok(session.sessionId);
      const first = await agent.generate({ session, prompt: "Introduce the lesson.", abortSignal: AbortSignal.timeout(30000) });
      assert.equal(first.text, "Ready to teach.");
      const checkpoint = await session.stop();
      assert.ok(checkpoint, "Stopping must return the official lifecycle checkpoint");
      const resumed = await agent.createSession({ sandboxSession, sessionId: session.sessionId, resumeFrom: JSON.parse(JSON.stringify(checkpoint)), abortSignal: AbortSignal.timeout(30000) });
      const second = await agent.generate({ session: resumed, prompt: "Continue the lesson.", abortSignal: AbortSignal.timeout(30000) });
      assert.equal(second.text, "Ready to teach.");
      assert.equal(resumed.sessionId, session.sessionId);
      await resumed.stop();
    }
    assert.ok(endpoint.requests.some(request => JSON.stringify(request).includes("Introduce the lesson.")));
    const continuation = endpoint.requests.find(request => JSON.stringify(request).includes("Continue the lesson."));
    assert.ok(continuation);
    assert.match(JSON.stringify(continuation), /Introduce the lesson\./);
    assert.match(JSON.stringify(continuation), /Ready to teach\./);
  } finally {
    await sandboxSession.stop();
    await endpoint.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("Eve HTTP host restores a real OpenCode question after host restart", { timeout: 180_000 }, async () => {
  const container = await realpath(await mkdtemp(join(process.cwd(), "native-host-")));
  const root = join(container, "app");
  // 1.0 resolves the agent directory inside its package.
  const agent = join(root, "agent");
  const runtimeRoot = join(container, "runtime");
  const endpoint = await startLoopbackModel({ toolRequest: {
    name: "ask_question", input: { question: "Review or continue?", options: [
      { label: "Review", description: "Review the lesson" }, { label: "Continue", description: "Continue learning" },
    ] },
  } });
  let server;
  try {
    await mkdir(join(agent, "tools"), { recursive: true });
    await mkdir(join(runtimeRoot, "home"), { recursive: true });
    await writeFile(join(root, "package.json"), JSON.stringify({ name: "native-host-fixture", private: true, type: "module" }));
    await writeFile(join(agent, "instructions.md"), "NATIVE_HOST_INSTRUCTIONS: Ask before continuing.\n");
    await writeFile(join(agent, "tools/ask_question.ts"), 'export { default } from "@dojofoo/harness/tools/ask_question";\n');
    const bin = fileURLToPath(new URL("./node_modules/.bin", import.meta.url));
    const environment = {
      PATH: `${bin}:${process.env.PATH}`, HOME: join(runtimeRoot, "home"),
      XDG_CONFIG_HOME: join(runtimeRoot, "home/config"),
      XDG_DATA_HOME: join(runtimeRoot, "home/data"),
      XDG_CACHE_HOME: join(runtimeRoot, "home/cache"), CI: "1",
    };
    await writeFile(join(agent, "agent.ts"), `
      import { defineAgent, defineDynamic } from "@dojofoo/harness";
      import { experimental_createHarnessModel, createLocalHarnessSandbox } from "@dojofoo/harness/adapters";
      import { createOpenCode } from "@ai-sdk/harness-opencode";
      export default defineAgent({
        build: { externalDependencies: ["@ai-sdk/harness-opencode", "@dojofoo/harness"] },
        model: defineDynamic(async () => {
          // As in Kyoshi: the sandbox is built where the model runs.
          const sandbox = createLocalHarnessSandbox(${JSON.stringify(runtimeRoot)}, {
            environment: ${JSON.stringify(environment)},
          });
          return { model: experimental_createHarnessModel({
            sandbox,
            model: "openai/fixture-first", sandboxConfig: { workDir: "course" },
            harness: createOpenCode({
              auth: { AI_GATEWAY_API_KEY: "fixture-only", AI_GATEWAY_BASE_URL: ${JSON.stringify(endpoint.baseURL)} },
              provider: "openai", port: 0, startupTimeoutMs: 30000,
              openCodeConfig: { small_model: "openai/fixture-first", enabled_providers: ["openai"] },
            }),
          }, { mode: "full" }).model, modelContextWindowTokens: 32000 };
        }),
      });
    `);
    server = createDevelopmentServer(root, { host: "127.0.0.1", port: 0, existing: "reject", resume: true });
    const { url } = await server.start();
    const created = await new Client({ baseUrl: url }).sessions.create({
      message: "Introduce the lesson.", signal: AbortSignal.timeout(60_000),
    });
    const parked = await created.delivery.result({ signal: AbortSignal.timeout(60_000) });
    assert.equal(parked.status, "awaiting-input", JSON.stringify(parked));
    assert.equal(parked.interactions.length, 1, JSON.stringify(parked));
    assert.equal(parked.interactions[0].request.prompt, "Review or continue?");
    const { interactionId } = parked.interactions[0];
    const saved = JSON.parse(JSON.stringify(created.session.state));
    await server.close();
    server = createDevelopmentServer(root, { host: "127.0.0.1", port: 0, existing: "reject", resume: true });
    const restarted = await server.start();
    const restored = new Client({ baseUrl: restarted.url }).sessions.attach(saved.sessionId, saved);
    const answer = await restored.respond([{ interactionId, optionId: "Review" }], { signal: AbortSignal.timeout(60_000) });
    const answered = await answer.result({ signal: AbortSignal.timeout(60_000) });
    assert.equal(answered.reply, "Ready to teach.", JSON.stringify(answered));
    assert.equal(endpoint.requestedTools.length, 1, "Restart must not request the question again");
    const events = await Array.fromAsync(answer.stream({ signal: AbortSignal.timeout(60_000) }));
    const settled = events.filter(event => event.type === "interaction.settled" && event.data.interactionId === interactionId);
    assert.equal(settled.length, 1, JSON.stringify(events));
    assert.equal(settled[0].data.outcome, "accepted");
    const withAnswer = endpoint.requests.find(request => request.input?.some(item => item.type === "function_call_output"));
    const receipts = withAnswer?.input.filter(item => item.type === "function_call_output");
    assert.equal(receipts?.length, 1);
    assert.match(receipts[0].output, /Review/);
    assert.match(JSON.stringify(withAnswer.input), /Introduce the lesson/);
    assert.match(JSON.stringify(withAnswer.input), /NATIVE_HOST_INSTRUCTIONS/);
    const next = await (await restored.send("Continue teaching.", { signal: AbortSignal.timeout(60_000) })).result();
    assert.equal(next.reply, "Ready to teach.", JSON.stringify(next));
    const continued = endpoint.requests.find(request => JSON.stringify(request.input).includes("Continue teaching."));
    assert.match(JSON.stringify(continued?.input), /Review/);
  } finally {
    await server?.close();
    // The dev server terminates its worker without running process exit
    // handlers, so the sandbox's OpenCode outlives the host (which is also how
    // the pending question survives the restart). Reap it here.
    for (const line of execFileSync("ps", ["-axo", "pgid=,command="], { encoding: "utf8" }).split("\n")) {
      if (line.includes(runtimeRoot)) try { process.kill(-Number.parseInt(line), "SIGKILL"); } catch {}
    }
    await endpoint.close();
    await rm(container, { recursive: true, force: true });
  }
});
