import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { observeWorkspacePath } from "@dojofoo/config/local-state";
import type { SessionRecord } from "@dojofoo/harness/api";
import { app } from "./app";
import { forgetHost, registerHost } from "./host-port";
import { createLocalAgentRuntime } from "./agent-api";
import { execFile } from "node:child_process";
import * as preparation from "@dojofoo/config/project-preparation";
import { kataWorkspace, removeRoots } from "./agent-session/test-kata.fixture";

// The real CLI unless a test scripts its answer
vi.mock("node:child_process", async importOriginal => {
  const actual = await importOriginal<typeof import("node:child_process")>();
  return { ...actual, execFile: vi.fn(actual.execFile) };
});


const roots: string[] = [];
const closers: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  vi.unstubAllEnvs();
  for (const close of closers.splice(0)) await close();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const secret = "a".repeat(64);
/** The workspace's session records, through the agent runtime; no host starts in these tests */
const sessions = createLocalAgentRuntime({ runtime: async () => { throw new Error("No host starts here"); } }).sessions;
function workspace(kind: "learner" | "draft" = "learner") {
  const root = mkdtempSync(resolve(tmpdir(), "dojo-host-port-"));
  roots.push(root);
  vi.stubEnv("DOJOFOO_HOME", resolve(root, "state"));
  writeFileSync(resolve(root, ".dojorc"), JSON.stringify({ currentDojo: "first", currentKata: null, editor: null }));
  mkdirSync(resolve(root, ".dojo"), { recursive: true });
  const dir = resolve(root, ".dojos", "first");
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(dir, "dojo.json"), JSON.stringify({ mode: "interactive", name: "First", version: "0.0.1", description: "Course", lessons: "lesson.json" }));
  writeFileSync(resolve(dir, "lesson.json"), JSON.stringify({ id: "intro", title: "Intro", steps: [{ id: "read", type: "present", title: "Read", content: "Material from first" }] }));
  writeFileSync(resolve(dir, "DOJO.md"), "PRIVATE-GUIDANCE-first\n");
  const workspaceId = observeWorkspacePath(root, { kind });
  return { root, workspaceId };
}
const record = (overrides: Partial<SessionRecord> = {}): SessionRecord => ({
  id: "wrun_1", agent: "opencode", persona: "sensei", createdAt: "2026-11-04T00:00:00.000Z", courseId: "first", model: "openai/gpt-4o", revision: 1,
  lifecycle: { status: "working", updatedAt: "2026-11-04T00:00:00.000Z" }, ...overrides,
});
const call = (workspaceId: string, persona: string, method: string, input: unknown, options: { bearer?: string; key?: string; origin?: string; sessionId?: string } = {}) =>
  app.fetch(new Request(`http://127.0.0.1:4567/api/host-port/${workspaceId}/${persona}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${options.bearer ?? secret}`, ...(options.origin ? { origin: options.origin } : {}) },
    body: JSON.stringify({ sessionId: options.sessionId ?? "wrun_1", idempotencyKey: options.key ?? crypto.randomUUID(), input }),
  }));
function register(workspaceId: string, persona: "sensei" | "kyoshi", baseUrl = "http://127.0.0.1:9", key = secret, agent: "opencode" | "codex" = "opencode") {
  registerHost(workspaceId, persona, { secret: key, endpoint: { baseUrl }, agent });
  closers.push(async () => forgetHost(workspaceId, persona));
}

/** A message of the conversation; an assistant message is a reply unless it names another phase (reasoning) */
type Message = { role: "user" | "assistant"; text: string; phase?: string };
/** An Eve host whose stream for a session holds its conversation: the same one for every session, or each session's own. */
async function transcriptEve(conversation: Message[] | ((sessionId: string) => Message[])) {
  const server = createServer((request, response) => {
    const match = /\/session\/([^/]+)\/stream$/u.exec(new URL(request.url!, "http://eve").pathname);
    if (!match) return response.writeHead(404).end();
    const messages = typeof conversation === "function" ? conversation(decodeURIComponent(match[1]!)) : conversation;
    const at = new Date().toISOString();
    const lines = [{ at, facts: [{ type: "session.started", data: { runtime: { agentId: "fake", agentName: "fake", eveVersion: "1.0.0-rc.1" } } }] }];
    let previous: string | null = null;
    messages.forEach((message, index) => {
      if (message.role === "user") {
        const turnId = `turn_${index}`;
        lines.push({ at, facts: [
          { type: "turn.started", data: { cause: { deliveryId: `d${index}` }, follows: previous, turnId }, scope: { turnId } } as never,
          { type: "delivery.consumed", data: { deliveryId: `d${index}`, turnId, parts: [{ kind: "text", text: message.text }] }, scope: { turnId } } as never,
        ] });
        previous = turnId;
      } else {
        lines.push({ at, facts: [
          { type: "content.completed", data: { partId: `p${index}`, phase: message.phase ?? "reply", kind: "text", value: message.text }, scope: { turnId: previous } } as never,
          { type: "turn.settled", data: { turnId: previous, outcome: "completed", reply: [`p${index}`] }, scope: { turnId: previous } } as never,
        ] });
      }
    });
    response.writeHead(200, { "content-type": "application/x-ndjson; charset=utf-8", "x-eve-stream-version": "27", "x-eve-stream-format": "ndjson",
      "x-eve-stream-tail-index": String(lines.length - 1) }).end(lines.map(line => JSON.stringify(line)).join("\n") + "\n");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  closers.push(() => new Promise(accept => server.close(accept)));
  return `http://127.0.0.1:${(server.address() as { port: number }).port}`;
}

describe("host port in the UI server", () => {
  it("serves Sensei's session and interactive context for a registered host", async () => {
    const { workspaceId } = workspace();
    register(workspaceId, "sensei");
    await sessions.save(workspaceId, record());
    expect(await (await call(workspaceId, "sensei", "session", {})).json()).toEqual({ result: { courseId: "first", mode: "interactive", model: "openai/gpt-4o", revision: 1 } });
    const context = (await (await call(workspaceId, "sensei", "context", {})).json()).result;
    expect(context).toMatchObject({ kind: "interactive", course: { id: "first", title: "First" }, guidance: "PRIVATE-GUIDANCE-first\n", lesson: { dojo: "first", current: { id: "read" } } });
    expect(context.lesson).not.toHaveProperty("references");
    expect(context.hash).toMatch(/^[0-9a-f]{64}$/u);
  });

  it("turn.check answers turn_interrupted for an interrupted record, for its interrupted turn after the status was cleared, and for another agent's record", async () => {
    const { workspaceId } = workspace();
    register(workspaceId, "sensei");
    const check = async (sessionId: string, turnId: string) => {
      const response = await call(workspaceId, "sensei", "turn.check", { turnId }, { sessionId });
      return { status: response.status, body: await response.json() };
    };
    await sessions.save(workspaceId, record({ id: "s-interrupted", lifecycle: { status: "interrupted", interruptedAt: "2026-11-04T00:00:00.000Z", interruptedTurnId: "t1", updatedAt: "2026-11-04T00:00:00.000Z" } }));
    expect(await check("s-interrupted", "t1")).toEqual({ status: 409, body: { error: "turn_interrupted", message: "This turn was interrupted by an agent switch." } });
    // A learner message cleared the status; the interrupted turn stays refused, a new turn runs
    await sessions.save(workspaceId, record({ id: "s-continued", lifecycle: { status: "working", interruptedTurnId: "t1", updatedAt: "2026-11-04T00:00:00.000Z" } }));
    expect((await check("s-continued", "t1")).status).toBe(409);
    expect(await check("s-continued", "t2")).toEqual({ status: 200, body: { result: { ok: true } } });
    // A host of one agent never runs another agent's session
    await sessions.save(workspaceId, record({ id: "s-codex", agent: "codex" }));
    expect((await check("s-codex", "t3")).status).toBe(409);
    expect((await check("wrun_1", "t4")).status).toBe(404);
  });

  it("refuses an earlier start's secret", async () => {
    const { workspaceId } = workspace();
    await sessions.save(workspaceId, record());
    register(workspaceId, "sensei", "http://127.0.0.1:9", "b".repeat(64));
    const refused = await call(workspaceId, "sensei", "session", {});
    expect(refused.status).toBe(401);
    expect(await refused.json()).toMatchObject({ error: "host_port_unauthorized" });
    expect((await call(workspaceId, "sensei", "session", {}, { bearer: "b".repeat(64) })).status).toBe(200);
  });

  it("refuses a browser request", async () => {
    const { workspaceId } = workspace();
    await sessions.save(workspaceId, record());
    register(workspaceId, "sensei");
    expect((await call(workspaceId, "sensei", "session", {}, { origin: "http://127.0.0.1:4567" })).status).toBe(401);
  });

  it("a pause then a settle moves the record from working to paused to idle", async () => {
    const { workspaceId } = workspace("draft");
    register(workspaceId, "kyoshi");
    await sessions.save(workspaceId, record({ persona: "kyoshi", courseId: undefined, lifecycle: { status: "working", beginPending: { idempotencyKey: "begin:wrun_1:0", sentAt: "x" }, updatedAt: "x" } }));
    expect((await call(workspaceId, "kyoshi", "turn.paused", { turnId: "turn_0", awaiting: ["q1"] })).status).toBe(200);
    expect((await sessions.list(workspaceId))[0]?.lifecycle).toMatchObject({ status: "paused", turnId: "turn_0" });
    expect((await call(workspaceId, "kyoshi", "turn.settled", { turnId: "turn_0", outcome: "completed" })).status).toBe(200);
    const settled = (await sessions.list(workspaceId))[0]?.lifecycle;
    expect(settled).toMatchObject({ status: "idle" });
    expect(settled).not.toHaveProperty("turnId");
    expect(settled).not.toHaveProperty("beginPending");
    expect((await call(workspaceId, "kyoshi", "session.ended", { outcome: "completed" })).status).toBe(200);
    expect((await sessions.list(workspaceId))[0]).toMatchObject({ endedAt: expect.any(String), lifecycle: { status: "idle" } });
  });

  it("a settle of a Sensei session captures learner evidence without tagged turns", async () => {
    const { root, workspaceId } = workspace();
    const eve = await transcriptEve([
      { role: "user", text: "[dojo:begin] Begin the lesson." }, { role: "assistant", text: "Ready to teach." },
      { role: "user", text: "I am unsure about loops." }, { role: "assistant", text: "Let's look at one." },
    ]);
    register(workspaceId, "sensei", eve);
    await sessions.save(workspaceId, record());
    expect((await call(workspaceId, "sensei", "turn.settled", { turnId: "turn_2", outcome: "completed" })).status).toBe(200);
    const evidence = JSON.parse(readFileSync(resolve(root, ".dojo/learner-evidence.json"), "utf8"));
    expect(evidence.version).toBe(1);
    const excerpts = evidence.entries.first as Array<{ text: string; source: { messageId: string; sessionId: string; lessonId: string } }>;
    expect(excerpts.map(entry => entry.text)).toEqual(["Ready to teach.", "I am unsure about loops.", "Let's look at one."]);
    expect(excerpts.map(entry => entry.source.messageId)).toEqual(["transcript-1", "transcript-2", "transcript-3"]);
    expect(excerpts[0]!.source).toMatchObject({ sessionId: "wrun_1", lessonId: "first" });
  });
});

describe("kata host-port methods", () => {
  const kataRoots: string[] = [];
  const cleanups: Array<() => void> = [];
  afterEach(() => { for (const cleanup of cleanups.splice(0)) cleanup(); vi.restoreAllMocks(); removeRoots(kataRoots); });
  it("binds hosted kata instructions to the requested lesson without changing the learner's current kata", async () => {
    const { root } = kata();
    const before = readFileSync(resolve(root, ".dojorc"), "utf8");
    const { runId } = await (await app.request("/api/control/courses/starter")).json();
    const { token } = await (await app.request("/api/control/launch-token")).json();
    const headers = { "x-dojofoo-launch-token": token };
    for (const id of ["001-first", "002-second"]) {
      const result = await app.request(`/api/control/learning-sessions/${runId}/sensei?lesson=${id}`, { headers });
      expect(result.status).toBe(200);
      const data = await result.json();
      expect(data.instructions).toContain("# " + id);
      expect(data.instructions).toContain("Teach carefully.");
    }
    expect(readFileSync(resolve(root, ".dojorc"), "utf8")).toBe(before);
  });

  function kata() {
    const workspace = kataWorkspace(kataRoots, { baseUrl: "http://127.0.0.1:9" });
    cleanups.push(workspace.cleanup);
    const start = (key: string) => registerHost(workspace.workspaceId, "sensei", { secret: key, endpoint: { baseUrl: "http://127.0.0.1:9" }, agent: "codex" });
    start(workspace.secret);
    const as = async (key: string, method: string, sessionId: string, input: unknown = {}) => {
      const response = await app.fetch(new Request(`http://127.0.0.1:4567/api/host-port/${workspace.workspaceId}/sensei/${method}`, {
        method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: JSON.stringify({ sessionId, idempotencyKey: crypto.randomUUID(), input }) }));
      return { status: response.status, body: await response.json() as { result?: any; error?: string } };
    };
    return { ...workspace, start, as };
  }
  const webState = (root: string, observationId: string, report: object) => writeFileSync(resolve(root, ".dojo/web.json"), JSON.stringify({ version: 4, threads: {},
    results: { "starter/001-first": report }, checkpoints: {}, observations: { "starter/001-first": { id: observationId, code: "", failureSignature: "", attempt: 1 } } }));
  const failing = { passed: 0, failed: 1, skipped: 0, total: 1, complete: false, tests: [{ name: "answers", suite: [], status: "failed", failureMessages: [] }] };

  it("kata context sends the file once until it changes, and again after a restart, a model change or an eviction", async () => {
    const { as, start, record, secret, file, workspaceId } = kata();
    const session = record();
    await sessions.save(workspaceId, session);
    const content = async (key = secret) => (await as(key, "context", session.id)).body.result as { kind: string; fileUnchanged?: true; context: { learner: { file: { content: string } } } };
    const first = await content();
    expect(first).toMatchObject({ kind: "kata", course: { id: "starter" }, lesson: { id: "001-first", source: expect.stringContaining("# 001-first"), fragmentIds: [] } });
    // The learner's file itself, so Sensei needs no file inspection
    expect(first.context.learner.file).toEqual({ path: "katas/001-first/solution.ts", language: "typescript", content: "export const answer = 0;\n" });
    expect(await content()).toMatchObject({ fileUnchanged: true, context: { learner: { file: { content: "" } } } });
    // The per-session instructions read never moves the marker
    expect((await as(secret, "context", session.id, { instructions: true })).body.result).not.toHaveProperty("fileUnchanged");
    writeFileSync(file, "export const answer = 1;\n");
    expect((await content()).context.learner.file.content).toBe("export const answer = 1;\n");
    expect(await content()).toMatchObject({ fileUnchanged: true });
    // A restart: the host's new secret
    start("c".repeat(64));
    expect(await content("c".repeat(64))).not.toHaveProperty("fileUnchanged");
    // A model change: a raised revision
    await sessions.save(workspaceId, { ...session, revision: 1 });
    expect(await content("c".repeat(64))).not.toHaveProperty("fileUnchanged");
    expect(await content("c".repeat(64))).toMatchObject({ fileUnchanged: true });
    // An eviction: a failed or cancelled settle
    await as("c".repeat(64), "turn.settled", session.id, { turnId: "t1", outcome: "cancelled" });
    expect(await content("c".repeat(64))).not.toHaveProperty("fileUnchanged");
  });

  it("check runs the lesson's checks for the record's course, not the current one", async () => {
    const { root, as, record, secret, workspaceId, messages } = kata();
    writeFileSync(resolve(root, ".dojorc"), JSON.stringify({ currentDojo: "tour", currentKata: null, editor: null, progress: {} }));
    const session = record();
    await sessions.save(workspaceId, session);
    vi.spyOn(preparation, "prepareWorkspace").mockResolvedValue(undefined as never);
    vi.mocked(execFile).mockImplementationOnce(((_command: string, _args: string[], _options: unknown, done: (error: null, stdout: string) => void) => { done(null, JSON.stringify({ total: 1, passed: 0, failed: 1, tests: [{ name: "answers", status: "failed" }], error: null })); return {}; }) as never);
    const { status, body } = await as(secret, "check", session.id);
    expect(status).toBe(200);
    expect(body.result).toMatchObject({ observationId: expect.any(String), report: { failed: 1, total: 1 } });
    expect(vi.mocked(execFile).mock.calls.at(-1)?.[1]).toEqual(expect.arrayContaining(["kata", "001-first", "--check", "--course", "starter"]));
    expect(JSON.parse(readFileSync(resolve(root, ".dojorc"), "utf8")).currentDojo).toBe("tour");
    expect(messages.filter(entry => entry.key.workspaceId === workspaceId).map(entry => entry.message.method))
      .toEqual(["lesson.check.started", "lesson.check.test", "lesson.check.completed"]);
    // Sensei's check names no request, so no page takes it for its own Check
    expect(messages.filter(entry => entry.key.workspaceId === workspaceId).map(entry => (entry.message.params as { checkId?: unknown }).checkId))
      .toEqual([undefined, undefined, undefined]);
  });

  it("navigate refuses an incomplete lesson and advances a passed one", async () => {
    const { root, as, record, secret, messages, workspaceId } = kata();
    const session = record();
    await sessions.save(workspaceId, session);
    expect(await as(secret, "navigate", session.id)).toMatchObject({ status: 409, body: { error: "lesson_incomplete" } });
    webState(root, "obs-pass", { ...failing, passed: 1, failed: 0, complete: true, tests: [] });
    expect(await as(secret, "navigate", session.id)).toEqual({ status: 200, body: { result: { courseId: "starter", lessonId: "002-second" } } });
    expect(readFileSync(resolve(root, "katas/002-second/solution.ts"), "utf8")).toBe("export const second = 0;\n");
    expect(JSON.parse(readFileSync(resolve(root, ".dojorc"), "utf8"))).toMatchObject({ currentKata: "002-second", progress: { starter: { lastActive: "002-second" } } });
    expect(messages.find(entry => entry.message.method === "lesson.navigated")).toMatchObject({ key: { courseId: "starter", lessonId: "001-first" },
      message: { params: { courseId: "starter", lessonId: "002-second" } } });
  });

  it("a context read marks the held report seen and drops it", async () => {
    const { root, as, record, secret, messages, workspaceId } = kata();
    webState(root, "obs-held", failing);
    const session = record({ lifecycle: { status: "working", updatedAt: "2026-11-04T00:00:00.000Z",
      heldReport: { observationId: "obs-held", text: "[dojo:check] Ran lesson checks.", heldAt: "2026-11-04T00:00:00.000Z" } } });
    await sessions.save(workspaceId, session);
    expect((await as(secret, "context", session.id)).body.result.context.learner.latestCheck).toMatchObject({ failed: 1 });
    expect((await sessions.list(workspaceId)).find(item => item.id === session.id)?.lifecycle?.heldReport).toBeUndefined();
    expect(messages.find(entry => entry.message.method === "lesson.check.report")?.message.params).toEqual({ observationId: "obs-held", state: "seen" });
  });
});

describe("Sensei's view of the learner", () => {
  const kataRoots: string[] = [];
  const cleanups: Array<() => void> = [];
  afterEach(() => { for (const cleanup of cleanups.splice(0)) cleanup(); vi.restoreAllMocks(); removeRoots(kataRoots); });
  const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

  /** A kata workspace whose running Sensei host serves each session's conversation from `conversations` */
  async function learner() {
    const conversations = new Map<string, Message[]>();
    const eve = await transcriptEve(sessionId => conversations.get(sessionId) ?? []);
    const workspace = kataWorkspace(kataRoots, { baseUrl: eve });
    cleanups.push(workspace.cleanup);
    await workspace.local.connect(workspace.workspaceId, { agent: "codex", persona: "sensei" });
    /** A Sensei conversation of a lesson whose turn settles with `messages` as its whole conversation */
    const settle = async (sessionId: string, messages: Message[], lessonId = "001-first") => {
      conversations.set(sessionId, messages);
      if (!await workspace.local.sessions.get(workspace.workspaceId, sessionId)) await workspace.local.sessions.save(workspace.workspaceId, workspace.record({ id: sessionId, lessonId }));
      expect((await workspace.call("turn.settled", sessionId, { turnId: "t", outcome: "completed" })).status).toBe(200);
    };
    const evidence = (lessonId = "001-first") => (JSON.parse(readFileSync(resolve(workspace.root, ".dojo/learner-evidence.json"), "utf8")) as {
      entries: Record<string, Array<{ role: string; text: string; truncated: boolean; source: { lessonId: string; sessionId: string; messageId: string; sha256: string } }>> })
      .entries[`starter/${lessonId}`] ?? [];
    const context = async (sessionId: string) => ((await workspace.call("context", sessionId, {})).body as { result: { context: { learner: {
      evidence?: Array<{ text: string; source: { messageId: string } }>; interpretations?: Array<Record<string, unknown>> } } } }).result.context.learner;
    return { ...workspace, settle, evidence, context };
  }

  it("a settled turn keeps the speaker and source of each message, never a tagged turn or Sensei's reasoning", async () => {
    const { settle, evidence } = await learner();
    await settle("s1", [{ role: "user", text: "[dojo:begin] Begin the lesson." }, { role: "assistant", text: "Private reasoning", phase: "reasoning" },
      { role: "assistant", text: "A callback is a function passed to another function." }, { role: "user", text: "I do not understand callbacks." }]);
    expect(evidence()).toEqual([
      { kind: "transcript-excerpt", role: "assistant", text: "A callback is a function passed to another function.", truncated: false,
        source: { lessonId: "001-first", sessionId: "s1", messageId: "transcript-1", sha256: sha256("A callback is a function passed to another function.") } },
      { kind: "transcript-excerpt", role: "user", text: "I do not understand callbacks.", truncated: false,
        source: { lessonId: "001-first", sessionId: "s1", messageId: "transcript-2", sha256: sha256("I do not understand callbacks.") } },
    ]);
  });

  it("keeps the eight most recent messages, each cut to 400 characters but hashed whole", async () => {
    const { settle, evidence } = await learner();
    const messages = Array.from({ length: 20 }, (_, i): Message => ({ role: "user", text: `${i}: ${"x".repeat(500)}` }));
    await settle("s1", messages);
    expect(evidence().map(entry => entry.source.messageId)).toEqual(Array.from({ length: 8 }, (_, i) => `transcript-${12 + i}`));
    expect(evidence().every(entry => entry.text.length === 400 && entry.truncated)).toBe(true);
    expect(evidence().at(-1)?.source.sha256).toBe(sha256(`19: ${"x".repeat(500)}`));
  });

  it("a settle that sees the same conversation again keeps one excerpt per message, updated to its latest text", async () => {
    const { settle, evidence } = await learner();
    await settle("s1", [{ role: "user", text: "Hi" }, { role: "assistant", text: "A callback" }]);
    const first = evidence();
    await settle("s1", [{ role: "user", text: "Hi" }, { role: "assistant", text: "A callback" }]);
    expect(evidence()).toEqual(first);
    await settle("s1", [{ role: "user", text: "Hi" }, { role: "assistant", text: "A callback is a function passed to another function." }]);
    expect(evidence().map(entry => entry.text)).toEqual(["Hi", "A callback is a function passed to another function."]);
    expect(evidence()[1]?.source.sha256).not.toBe(first[1]?.source.sha256);
  });

  it("a new conversation keeps the earlier one's excerpts, and adds its own", async () => {
    const { settle, evidence } = await learner();
    await settle("old-session", [{ role: "user", text: "Hi" }, { role: "assistant", text: "We already discussed expression bodies." }]);
    const earlier = evidence();
    await settle("new-session", []);
    expect(evidence()).toEqual(earlier);
    await settle("new-session", [{ role: "user", text: "I still need help with the block body." }]);
    expect(evidence().map(entry => entry.source.sessionId)).toEqual(["old-session", "old-session", "new-session"]);
  });

  it("the lesson's context carries the four most recent excerpts of the last completed lesson and of this one", async () => {
    const { root, local, workspaceId, record, settle, context } = await learner();
    writeFileSync(resolve(root, ".dojorc"), JSON.stringify({ currentDojo: "starter", currentKata: "002-second", editor: null,
      progress: { starter: { completed: ["001-first"], lastActive: "002-second" } } }));
    await settle("s1", Array.from({ length: 8 }, (_, i): Message => ({ role: "assistant", text: `Earlier ${i}` })));
    await settle("s2", Array.from({ length: 8 }, (_, i): Message => ({ role: "user", text: `Current ${i}` })), "002-second");
    expect((await context("s2")).evidence?.map(entry => entry.text)).toEqual(["Earlier 4", "Earlier 5", "Earlier 6", "Earlier 7", "Current 4", "Current 5", "Current 6", "Current 7"]);
    // The first lesson has no completed lesson before it
    const first = record({ id: "s3" });
    await local.sessions.save(workspaceId, first);
    expect((await context("s3")).evidence?.map(entry => entry.text)).toEqual(["Earlier 4", "Earlier 5", "Earlier 6", "Earlier 7"]);
  });

  describe("observe", () => {
    const conversation: Message[] = [
      { role: "user", text: "I do not know what a callback is." },
      { role: "assistant", text: "A callback is a function passed to another function." },
      { role: "user", text: "I can explain callbacks now. I was confused by the name." },
    ];
    const cite = (index: number) => ({ sessionId: "s1", messageId: `transcript-${index}`, sha256: sha256(conversation[index]!.text) });
    const input = (overrides: Record<string, unknown> = {}) => ({ category: "uncertainty", interpretation: "Learner reports unfamiliarity with callbacks.", status: "active",
      source: cite(0), ...overrides });
    async function observing() {
      const workspace = await learner();
      await workspace.settle("s1", conversation);
      const observe = async (value: unknown) => {
        const { status, body } = await workspace.call("observe", "s1", value);
        return { status, body: body as { result?: { observation: { id: string; evidence: { role: string; text: string } } }; message?: string } };
      };
      return { ...workspace, observe };
    }

    it("keeps a bounded interpretation with the excerpt it cites, once", async () => {
      const { observe, context, evidence } = await observing();
      const { status, body } = await observe(input());
      expect(status).toBe(200);
      expect(body.result?.observation.evidence).toEqual(evidence()[0]);
      expect(body.result?.observation).not.toHaveProperty("mastery");
      await observe(input());
      expect((await context("s1")).interpretations).toEqual([body.result?.observation]);
    });

    it("does not take a teacher's explanation as the learner's understanding", async () => {
      const { observe } = await observing();
      expect(await observe(input({ category: "understanding", source: cite(1) }))).toMatchObject({ status: 422, body: { message: expect.stringContaining("needs a user message") } });
      expect((await observe(input({ category: "support", source: cite(1) }))).body.result?.observation.evidence.role).toBe("assistant");
    });

    it("refuses an invented, stale or another course's citation", async () => {
      const { observe, root } = await observing();
      for (const source of [{ ...cite(0), sha256: "f".repeat(64) }, { ...cite(0), sessionId: "unrelated-session" }]) {
        expect(await observe(input({ source }))).toMatchObject({ status: 422, body: { message: expect.stringContaining("not available") } });
      }
      // The same excerpt, kept for another course
      const file = resolve(root, ".dojo/learner-evidence.json");
      const stored = JSON.parse(readFileSync(file, "utf8"));
      writeFileSync(file, JSON.stringify({ ...stored, entries: { tour: stored.entries["starter/001-first"] } }));
      expect(await observe(input())).toMatchObject({ status: 422, body: { message: expect.stringContaining("not available") } });
    });

    it("replaces an earlier interpretation that newer learner evidence corrects", async () => {
      const { observe, context } = await observing();
      const first = (await observe(input())).body.result!.observation;
      const corrected = await observe(input({ status: "resolved", interpretation: "Learner says the terminology is clear now; transfer has not been demonstrated.",
        source: cite(2), replaces: first.id }));
      expect((await context("s1")).interpretations).toEqual([corrected.body.result?.observation]);
      expect(corrected.body.result?.observation.evidence.text).toContain("I can explain callbacks now");
      expect(await observe(input({ source: cite(2), replaces: first.id }))).toMatchObject({ status: 422, body: { message: expect.stringContaining("does not exist") } });
    });

    it("refuses an unsupported field and keeps only the 24 most recent interpretations", async () => {
      const { observe, context } = await observing();
      expect((await observe(input({ mastery: 100 }))).status).toBe(422);
      for (let i = 0; i < 30; i++) expect((await observe(input({ interpretation: `Observation ${i}` }))).status).toBe(200);
      const interpretations = (await context("s1")).interpretations!;
      expect(interpretations).toHaveLength(24);
      expect(interpretations[0]?.interpretation).toBe("Observation 6");
    });
  });

  it("Sensei can show only the fragments the lesson authored for the learner, and the page reads their material", async () => {
    const { root, workspaceId, local, record, call } = await learner();
    writeFileSync(resolve(root, ".dojos/starter/katas/001-first/SENSEI.md"), `# Lesson
<TeachingPolicy>Never reveal this.</TeachingPolicy>
<Present id="example">
## Visible example
<RegexWorkbench input="Ada   Lovelace" pattern="\\s+" flags="g" replacement="-" />
</Present>`);
    const session = record();
    await local.sessions.save(workspaceId, session);
    expect(((await call("context", session.id, {})).body as { result: { lesson: { fragmentIds: string[] } } }).result.lesson.fragmentIds).toEqual(["example"]);
    expect(await call("show", session.id, { fragmentId: "example" })).toEqual({ status: 200, body: { result: { fragmentId: "example" } } });
    expect(await call("show", session.id, { fragmentId: "invented" })).toMatchObject({ status: 422, body: { message: expect.stringContaining("Lesson fragment not found") } });
    const lesson = await (await app.request(`/api/workspaces/${workspaceId}/courses/starter/lessons/001-first`)).json();
    expect(lesson.fragments).toEqual({ example: '## Visible example\n<RegexWorkbench input="Ada   Lovelace" pattern="\\s+" flags="g" replacement="-" />' });
  });

  it("the lesson's context names the course's completed lessons, never the current one", async () => {
    const { root, workspaceId, local, record, call } = await learner();
    const second = record({ id: "s2", lessonId: "002-second" });
    await local.sessions.save(workspaceId, second);
    const completed = async () => ((await call("context", second.id, {})).body as { result: { context: { course: { completedLessons: unknown[] } } } }).result.context.course;
    expect(await completed()).toEqual({ id: "starter", completedLessons: [] });
    writeFileSync(resolve(root, ".dojorc"), JSON.stringify({ currentDojo: "starter", currentKata: "002-second", editor: null,
      progress: { starter: { completed: ["001-first", "002-second"], lastActive: "002-second" } } }));
    const first = await (await app.request(`/api/workspaces/${workspaceId}/courses/starter/lessons/001-first`)).json();
    expect(await completed()).toEqual({ id: "starter", completedLessons: [{ id: "001-first", title: first.title, summary: first.lessons[0].summary }] });
  });
});
