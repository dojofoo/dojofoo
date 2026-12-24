import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OneShotRequest } from "@dojofoo/harness/adapters";
import { observeWorkspacePath } from "@dojofoo/config/local-state";
import { criterionIds } from "@dojofoo/agents/evaluation/judges";
import type { EvaluationReport } from "@dojofoo/agents/evaluation/run";
import { app } from "../app";
import { createLocalAgentRuntime } from "../agent-api";
import { forgetHost } from "../host-port";
import { evaluationRunner } from "./evaluations";
import { oneShotRoles } from "./roles";

vi.mock("../../lib/course-evals", () => ({ courseEvalsEnabled: true }));

// evaluateAuthoredCourse would run a real trial with a Sensei host and judges; each test replaces it, or only its one-shot model call
const original = { ...evaluationRunner };
const roots: string[] = [];
const closers: Array<() => unknown> = [];
afterEach(async () => {
  Object.assign(evaluationRunner, original);
  for (const close of closers.splice(0)) await close();
  vi.unstubAllEnvs();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const validSensei = "# Lesson\n\n## Start\n\n- **Hook:** h\n- **Builds on:** b\n- **First move:** f\n\n## Teach\n\n## Stumbling points\n\n## Evidence\n\n## Review\n\n- **Boundary:** b\n- **Predict:** p\n";
const consent = { enabled: true, teacher: { harness: "codex", model: "teacher" }, learner: { harness: "codex", model: "learner" } };
const secret = "e".repeat(64);

/** A registered draft that passes the evaluation's request checks, on `agent`, with consent unless `enabled` is false */
function draft(agent = "opencode", enabled = true) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "dojo-evaluations-")));
  roots.push(root);
  vi.stubEnv("DOJOFOO_HOME", resolve(root, "home"));
  const lessons = ["first", "second"];
  writeFileSync(join(root, "dojo.yaml"), "mode: katas\nname: running-totals\nversion: 0.0.1\ndescription: Keep a running total.\nlanguage: TypeScript\ntest: pnpm test\nkatas:\n"
    + lessons.map(lesson => `  - name: ${lesson}\n    template: src/${lesson}/solution.ts\n    test: src/${lesson}/solution.test.ts\n    description: The ${lesson} step.\n    difficulty: 1\n`).join(""));
  writeFileSync(join(root, "DOJO.md"), "# Running totals\n\nTeach the empty case before the loop.\n");
  writeFileSync(join(root, "README.md"), "# Course\n\nWhat the learner builds.\n");
  mkdirSync(join(root, "src"));
  writeFileSync(join(root, "src/INTRO.md"), "# Chapter\n\nWhat this chapter covers.\n");
  for (const lesson of lessons) {
    mkdirSync(join(root, "src", lesson));
    writeFileSync(join(root, "src", lesson, "INTRO.md"), `# ${lesson}\n\nWhat this lesson covers.\n`);
    writeFileSync(join(root, "src", lesson, "SENSEI.md"), validSensei);
    writeFileSync(join(root, "src", lesson, "solution.ts"), "");
    writeFileSync(join(root, "src", lesson, "solution.test.ts"), 'it("works", () => {});');
  }
  mkdirSync(join(root, ".dojo"));
  writeFileSync(join(root, ".dojo/runtimes.json"), JSON.stringify({ agent, models: { [agent]: "chosen-model" } }));
  writeFileSync(join(root, ".dojo/evaluation-settings.json"), JSON.stringify({ ...consent, enabled }));
  const workspaceId = observeWorkspacePath(root, { kind: "draft" });
  /** The authoring page's Evaluate */
  const evaluate = async (callId: string, lessonIds = ["first"]) => {
    const response = await app.request(`/api/authoring/evals?workspace=${workspaceId}`, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ lessonIds, callId }) });
    return { status: response.status, body: await response.json() as Record<string, any> };
  };
  return { root, workspaceId, evaluate };
}

const report = (root: string): EvaluationReport => ({ version: 1, directory: join(root, ".dojo/evaluations/run-x"), materialHash: "hash", lessonIds: ["first"],
  status: "passed", stage: "teaching", startedAt: "start", completedAt: "end" });
const verdict = JSON.stringify({ criteria: criterionIds.map(id => ({ id, pass: true, evidence: "e", improvement: "none" })), overall: "pass", limitation: "Fixture" });

describe("evaluating a draft from the authoring page", () => {
  it("refuses a second evaluation of the same draft while one runs", async () => {
    const { root, evaluate } = draft();
    const release = Promise.withResolvers<void>();
    evaluationRunner.course = vi.fn(async () => { await release.promise; return report(root); });
    const first = evaluate("one");
    await vi.waitFor(() => expect(evaluationRunner.course).toHaveBeenCalledOnce());
    // The same call delivered again is refused too, so it never runs twice
    for (const callId of ["two", "one"]) expect(await evaluate(callId)).toMatchObject({ status: 409, body: { code: "evaluation_running" } });
    release.resolve();
    expect(await first).toMatchObject({ status: 200, body: { root, attempt: 1, remaining: 2, report: { status: "passed" } } });
    expect((await evaluate("two")).body).toMatchObject({ attempt: 2 });
    expect(evaluationRunner.course).toHaveBeenCalledTimes(2);
  });

  it("answers a call made again with its receipt, without spending another attempt", async () => {
    const { root, evaluate } = draft();
    evaluationRunner.course = vi.fn(async () => report(root));
    const first = await evaluate("same");
    expect(first.body).toMatchObject({ attempt: 1, remaining: 2 });
    expect(await evaluate("same")).toEqual(first);
    expect(evaluationRunner.course).toHaveBeenCalledOnce();
  });

  it("allows three attempts per lesson set, in either order, and refuses a fourth", async () => {
    const { root, evaluate } = draft();
    evaluationRunner.course = vi.fn(async () => report(root));
    expect((await evaluate("one", ["first", "second"])).status).toBe(200);
    expect((await evaluate("two", ["second", "first"])).status).toBe(200);
    expect((await evaluate("three", ["first", "second"])).status).toBe(200);
    expect(await evaluate("four", ["second", "first"])).toMatchObject({ status: 409, body: { code: "allowance_exhausted", error: expect.stringContaining("allowance exhausted") } });
    // Another lesson set has its own allowance
    expect((await evaluate("five", ["first"])).body).toMatchObject({ attempt: 1 });
    expect(evaluationRunner.course).toHaveBeenCalledTimes(4);
  });

  it("keeps a crashed run as an infrastructure failure, and answers it again without rerunning", async () => {
    const { evaluate } = draft();
    evaluationRunner.course = vi.fn(async () => { throw new Error("trial disconnected"); });
    const first = await evaluate("same");
    expect(first).toMatchObject({ status: 200, body: { attempt: 1, remaining: 2, report: { status: "infrastructure-failed", error: "trial disconnected" } } });
    expect(await evaluate("same")).toEqual(first);
    expect(evaluationRunner.course).toHaveBeenCalledOnce();
  });

  it("refuses without consent before any attempt", async () => {
    const { root, evaluate } = draft("opencode", false);
    evaluationRunner.course = vi.fn(async () => report(root));
    expect(await evaluate("one")).toMatchObject({ status: 409, body: { code: "not_enabled" } });
    rmSync(join(root, ".dojo/evaluation-settings.json"));
    expect(await evaluate("one")).toMatchObject({ status: 409, body: { code: "not_enabled" } });
    expect(evaluationRunner.course).not.toHaveBeenCalled();
    expect(existsSync(join(root, ".dojo/evaluation-allowances"))).toBe(false);
  });

  it("refuses a draft on an agent that is not offered", async () => {
    const { root, evaluate } = draft("cursor");
    evaluationRunner.course = vi.fn(async () => report(root));
    expect(await evaluate("one")).toMatchObject({ status: 409, body: { code: "agent_not_offered" } });
    expect(evaluationRunner.course).not.toHaveBeenCalled();
    expect(existsSync(join(root, ".dojo/evaluation-allowances"))).toBe(false);
  });

  it("evaluates a Pi draft on Pi with the draft's model, and keeps the evidence and the receipt", async () => {
    const { root, evaluate } = draft("pi");
    // Only the one-shot model call is replaced; the roles around it are the real ones
    const requests: OneShotRequest[] = [];
    const oneShot = async (request: OneShotRequest) => { requests.push(request); return { text: verdict }; };
    evaluationRunner.roles = options => oneShotRoles({ ...options, oneShot });
    // As evaluateAuthoredCourse asks its material panel once
    evaluationRunner.course = vi.fn(async input => {
      await input.judge!({ "SENSEI.md": "guidance" }, input.signal);
      return report(root);
    });
    expect((await evaluate("pi-call")).body).toMatchObject({ attempt: 1, remaining: 2, report: { status: "passed" } });
    expect(requests).toHaveLength(2);
    for (const request of requests) expect(request).toMatchObject({ agent: "pi", model: "chosen-model", stateDirectory: resolve(root, "home/state") });
    const [handoff] = readdirSync(join(root, ".dojo/handoffs"));
    expect(handoff).toMatch(/^run-/u);
    expect(readdirSync(join(root, ".dojo/handoffs", handoff!, "panel-1")).sort()).toEqual(["judge-1.json", "judge-2.json", "prompt.txt", "schema.json"]);
    const [allowance] = readdirSync(join(root, ".dojo/evaluation-allowances"));
    const receipts = readdirSync(join(root, ".dojo/evaluation-allowances", allowance!)).filter(name => name.endsWith(".json"));
    expect(receipts).toHaveLength(1);
    expect(JSON.parse(readFileSync(join(root, ".dojo/evaluation-allowances", allowance!, receipts[0]!), "utf8"))).toMatchObject({ attempt: 1, remaining: 2, report: { status: "passed" } });
  });
});

describe("Kyoshi's evaluate tool over the host port", () => {
  /** A draft whose Kyoshi host is running, and the host port as that host calls it */
  async function kyoshi(enabled = true) {
    const fixture = draft("opencode", enabled);
    const local = createLocalAgentRuntime({ runtime: async () => ({ start: async () => ({ url: "http://127.0.0.1:9", secret }), close: async () => {} }) });
    await local.connect(fixture.workspaceId, { agent: "opencode", persona: "kyoshi" });
    closers.push(() => forgetHost(fixture.workspaceId, "kyoshi"));
    const call = async (method: string, input: unknown, key: string = crypto.randomUUID()) => {
      const response = await app.request(`http://127.0.0.1:4567/api/host-port/${fixture.workspaceId}/kyoshi/${method}`, { method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${secret}` }, body: JSON.stringify({ sessionId: "k1", idempotencyKey: key, input }) });
      return { status: response.status, body: await response.json() as { result?: any; error?: string } };
    };
    const status = async (trialId: string) => (await call("evaluation.status", { trialId })).body.result;
    return { ...fixture, call, status };
  }

  it("starts the UI server's evaluation once per tool call, and reports its status", async () => {
    const { root, call, status } = await kyoshi();
    const finished = Promise.withResolvers<void>();
    evaluationRunner.course = vi.fn(async () => { await finished.promise; return report(root); });
    const started = await call("evaluation.start", { lessonIds: ["first"] }, "k1:call_1");
    expect(started.body.result.trialId).toEqual(expect.any(String));
    await vi.waitFor(() => expect(evaluationRunner.course).toHaveBeenCalledWith(expect.objectContaining({ root, lessonIds: ["first"] })));
    expect(await status(started.body.result.trialId)).toEqual({ status: "running" });
    finished.resolve();
    await vi.waitFor(async () => expect(await status(started.body.result.trialId)).toEqual({ status: "finished", result: { attempt: 1, remaining: 2, report: report(root) } }));
    // The same tool call returns the same trial without starting another
    expect((await call("evaluation.start", { lessonIds: ["first"] }, "k1:call_1")).body.result.trialId).toBe(started.body.result.trialId);
    expect(evaluationRunner.course).toHaveBeenCalledOnce();
    expect((await call("evaluation.status", { trialId: "unknown" })).status).toBe(404);
    expect((await call("evaluation.start", { lessonIds: [] })).status).toBe(422);
  });

  it("an aborted tool call cancels the evaluation", async () => {
    const { call, status } = await kyoshi();
    evaluationRunner.course = vi.fn(input => new Promise<EvaluationReport>((_resolve, reject) =>
      input.signal.addEventListener("abort", () => reject(input.signal.reason), { once: true })));
    const { body: { result: { trialId } } } = await call("evaluation.start", { lessonIds: ["first"] }, "k1:call_2");
    await vi.waitFor(() => expect(evaluationRunner.course).toHaveBeenCalled());
    expect((await call("evaluation.cancel", { trialId }, "k1:call_2:cancel")).status).toBe(200);
    await vi.waitFor(async () => expect(await status(trialId)).toEqual({ status: "failed", error: "The evaluation was cancelled before it finished." }));
    expect((await call("evaluation.cancel", { trialId: "unknown" })).status).toBe(404);
  });

  it("a refused evaluation reports its code", async () => {
    const { call, status } = await kyoshi(false);
    const { body: { result: { trialId } } } = await call("evaluation.start", { lessonIds: ["first"] }, "k1:call_3");
    await vi.waitFor(async () => expect(await status(trialId)).toMatchObject({ status: "failed", code: "not_enabled" }));
  });
});
