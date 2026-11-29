import { execFile } from "node:child_process";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Client } from "@dojofoo/harness/client";
import { startEve } from "@dojofoo/harness/api/fixtures";
import type { SessionLifecycle } from "@dojofoo/harness/api";
import * as preparation from "@dojofoo/config/project-preparation";
import { app } from "../app";
import { hostPortServer } from "../host-port";
import { createLessonSocket } from "../session/lesson-socket";
import { kataWorkspace, removeRoots } from "./test-kata.fixture";

// The lesson checks run through the CLI; each check here fails one test
vi.mock("node:child_process", async importOriginal => {
  const actual = await importOriginal<typeof import("node:child_process")>();
  return { ...actual, execFile: vi.fn(actual.execFile) };
});

let eve: Awaited<ReturnType<typeof startEve>>;
beforeAll(async () => { eve = await startEve(); }, 120_000);
afterAll(async () => { await eve?.close(); }, 60_000);
const roots: string[] = [];
const cleanups: Array<() => void> = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  vi.mocked(execFile).mockReset();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  removeRoots(roots);
});

const network = globalThis.fetch;
/** The report POSTs the UI server sends to the Eve host */
function watchReports() {
  const sent: Array<{ url: string; body: { message: string; idempotencyKey: string; turnPolicy?: string } }> = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (request.method === "POST" && /\/eve\/v1\/session\/[^/]+$/u.test(new URL(request.url).pathname)) {
      const body = JSON.parse(await request.clone().text());
      if (String(body.message).startsWith("[dojo:check]")) sent.push({ url: request.url, body });
    }
    return network(request);
  });
  return sent;
}

async function setup() {
  const workspace = kataWorkspace(roots, eve);
  cleanups.push(workspace.cleanup);
  // Starts the fixture host, which registers its secret and get-or-create with the host port
  await workspace.local.connect(workspace.workspaceId, { agent: "codex", persona: "sensei" });
  const session = async (lifecycle: Partial<SessionLifecycle> = {}, lessonId = "001-first") => {
    const { session: created } = await new Client({ baseUrl: eve.baseUrl }).sessions.create();
    const record = workspace.record({ id: created.id, lessonId, lifecycle: { status: "idle", updatedAt: new Date().toISOString(), ...lifecycle } });
    await workspace.local.sessions.save(workspace.workspaceId, record);
    return record;
  };
  const lifecycleOf = async (id: string) => (await workspace.local.sessions.get(workspace.workspaceId, id))?.lifecycle;
  const cards = () => workspace.messages.filter(entry => entry.message.method === "lesson.check.report").map(entry => entry.message.params as { observationId: string; state: string });
  // The learner's Check button: a lesson socket request; its report state is the card's label
  const socket = createLessonSocket({ runtime: workspace.local });
  vi.spyOn(preparation, "prepareWorkspace").mockResolvedValue(undefined as never);
  vi.mocked(execFile).mockImplementation(((_command: string, _args: string[], _options: unknown, done: (error: null, stdout: string) => void) => {
    done(null, JSON.stringify({ total: 1, passed: 0, failed: 1, tests: [{ name: "answers", status: "failed" }], error: null }));
    return {};
  }) as never);
  const check = async (lessonId = "001-first") => {
    const tab = { id: crypto.randomUUID(), peers: [], send: () => {},
      request: new Request(`http://127.0.0.1:4567/api/session?workspace=${workspace.workspaceId}&course=starter&lesson=${lessonId}`) };
    await socket.message(tab, JSON.stringify({ jsonrpc: "2.0", id: 1, method: "lesson.check", params: { courseId: "starter", lessonId } }));
    const completed = workspace.messages.filter(entry => entry.message.method === "lesson.check.completed").at(-1)!.message.params as { observation: { id: string } };
    return { observationId: completed.observation.id, state: cards().filter(card => card.observationId === completed.observation.id).at(-1)?.state };
  };
  const save = (content: string) => app.request(`/api/workspaces/${workspace.workspaceId}/courses/starter/lessons/001-first/files/solution`, { method: "PUT",
    headers: { "content-type": "application/json" }, body: JSON.stringify({ content }) });
  return { ...workspace, session, lifecycleOf, cards, check, save };
}

describe("check reports", () => {
  it("a report is sent with turnPolicy queue and its own idempotency key when idle", async () => {
    const { session, lifecycleOf, cards, check } = await setup();
    const record = await session();
    const sent = watchReports();
    const { observationId, state } = await check();
    expect(state).toBe("sent");
    // A bodyless create may answer 409 session_not_ready first; every retry keeps the key
    expect(new Set(sent.map(entry => entry.body.idempotencyKey))).toEqual(new Set([`check:${record.id}:${observationId}`]));
    expect(sent[0]!.body).toMatchObject({ idempotencyKey: `check:${record.id}:${observationId}`, turnPolicy: "queue" });
    expect(sent[0]!.body.message).toMatch(/^\[dojo:check\] Ran lesson checks\.\n\n\{"instruction":/u);
    expect(JSON.parse(sent[0]!.body.message.split("\n\n")[1]!)).toMatchObject({ attempt: 1, codeChanged: true, report: { failed: 1 } });
    expect((await lifecycleOf(record.id))?.sentReport).toMatchObject({ observationId, deliveryId: expect.any(String) });
    expect(cards()).toEqual([{ observationId, state: "sent" }]);
  }, 60_000);

  it("held while working, paused or a begin is pending, and sent after the settle answer", async () => {
    const { session, lifecycleOf, cards, check, local, workspaceId, secret } = await setup();
    const working = await session({ status: "working" });
    const paused = await session({ status: "paused", turnId: "t-paused" }, "002-second");
    const sent = watchReports();
    const held = async (lessonId: string, sessionId: string) => {
      const { observationId, state } = await check(lessonId);
      expect(state).toBe("held");
      expect((await lifecycleOf(sessionId))?.heldReport).toMatchObject({ observationId, text: expect.stringMatching(/^\[dojo:check\] /u) });
      return observationId;
    };
    const workingReport = await held("001-first", working.id);
    await held("002-second", paused.id);
    // Idle, but its begin has not settled (decision 31)
    await local.sessions.save(workspaceId, { ...paused, lifecycle: { status: "idle", updatedAt: new Date().toISOString(),
      beginPending: { idempotencyKey: `begin:${paused.id}:0`, sentAt: new Date().toISOString(), attempt: 0 } } });
    await held("002-second", paused.id);
    expect(sent).toEqual([]);
    expect(cards().map(card => card.state)).toEqual(["held", "held", "held"]);
    // The settle's answer goes first; the held report only once its body has been read
    const response = await hostPortServer(new Request(`http://127.0.0.1/api/host-port/${encodeURIComponent(workspaceId)}/sensei/turn.settled`, {
      method: "POST", headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
      body: JSON.stringify({ sessionId: working.id, idempotencyKey: `${working.id}:t1:settled`, input: { turnId: "t1", outcome: "completed" } }),
    }));
    // Answered, body not yet read: nothing has gone out
    expect(sent).toEqual([]);
    expect(await response.json()).toEqual({ result: { ok: true } });
    await vi.waitFor(() => expect(sent.map(entry => entry.body.idempotencyKey)).toEqual([`check:${working.id}:${workingReport}`]), { timeout: 10_000 });
    await vi.waitFor(async () => expect((await lifecycleOf(working.id))?.sentReport?.observationId).toBe(workingReport));
    expect((await lifecycleOf(working.id))?.heldReport).toBeUndefined();
  }, 60_000);

  it("dropped on a save and on session.ended", async () => {
    const { session, lifecycleOf, cards, call, check, save } = await setup();
    const record = await session({ status: "working" });
    const saved = await check();
    expect((await save("export const answer = 1;\n")).status).toBe(200);
    expect((await lifecycleOf(record.id))?.heldReport).toBeUndefined();
    const ended = await check();
    await call("session.ended", record.id, { outcome: "completed" });
    expect((await lifecycleOf(record.id))?.heldReport).toBeUndefined();
    expect(cards()).toEqual([
      { observationId: saved.observationId, state: "held" }, { observationId: saved.observationId, state: "dropped" },
      { observationId: ended.observationId, state: "held" }, { observationId: ended.observationId, state: "dropped" },
    ]);
    // With no usable conversation the card says Sensei hasn't seen it
    expect((await check()).state).toBe("dropped");
  }, 60_000);

  it("seen on delivery.consumed", async () => {
    const { session, lifecycleOf, cards, call, check } = await setup();
    const record = await session();
    const { observationId } = await check();
    const { deliveryId } = (await lifecycleOf(record.id))!.sentReport!;
    await call("delivery.consumed", record.id, { deliveryId: "another-delivery" });
    expect((await lifecycleOf(record.id))?.sentReport?.seenAt).toBeUndefined();
    await call("delivery.consumed", record.id, { deliveryId });
    expect((await lifecycleOf(record.id))?.sentReport?.seenAt).toEqual(expect.any(String));
    expect(cards().at(-1)).toEqual({ observationId, state: "seen" });
  }, 60_000);

  it("a settle with resumeFailedAt replaces the session once, sends session.replaced and moves the held report to the replacement", async () => {
    const { session, call, messages, local, workspaceId } = await setup();
    const old = await session({ status: "working", resumeFailedAt: new Date().toISOString(),
      heldReport: { observationId: "obs-moved", text: "[dojo:check] Ran lesson checks.\n\n{}", heldAt: new Date().toISOString() } });
    await call("turn.settled", old.id, { turnId: "t1", outcome: "failed" });
    const records = () => local.sessions.list(workspaceId);
    // The old record names its replacement before the held report moves there, so wait for the move itself
    await vi.waitFor(async () => {
      const current = await records();
      const next = current.find(record => record.id === current.find(item => item.id === old.id)?.replacedBy);
      expect(next).toMatchObject({ courseId: "starter", lessonId: "001-first", lifecycle: { heldReport: { observationId: "obs-moved" } } });
    }, { timeout: 30_000 });
    const replacedBy = (await records()).find(record => record.id === old.id)!.replacedBy!;
    expect((await records()).find(record => record.id === old.id)?.lifecycle?.heldReport).toBeUndefined();
    await vi.waitFor(() => expect(messages.filter(entry => entry.message.method === "session.replaced").map(entry => entry.message.params))
      .toEqual([{ from: old.id, to: replacedBy }]));
    // A second settle of the old session finds the same replacement, and says so again
    await call("turn.settled", old.id, { turnId: "t2", outcome: "failed" });
    await vi.waitFor(() => expect(messages.filter(entry => entry.message.method === "session.replaced").map(entry => entry.message.params))
      .toEqual([{ from: old.id, to: replacedBy }, { from: old.id, to: replacedBy }]), { timeout: 30_000 });
    expect((await records()).filter(record => record.courseId === "starter" && record.lessonId === "001-first" && record.id !== old.id)).toHaveLength(1);
  }, 60_000);
});
