import { afterEach, describe, expect, it, vi } from "vitest";
import type { EveDelivery, SessionLifecycle } from "@dojofoo/harness/api";
import { fakeEve } from "./test-eve.fixture";
import { kataWorkspace, removeRoots } from "./test-kata.fixture";

const roots: string[] = [];
const cleanups: Array<() => unknown> = [];
afterEach(async () => { for (const cleanup of cleanups.splice(0)) await cleanup(); vi.restoreAllMocks(); vi.unstubAllEnvs(); removeRoots(roots); });

const at = "2026-11-04T00:00:01.000Z";
const begin = { idempotencyKey: "begin:s1:0", sentAt: at };
const cancelledBegin = { ...begin, attempt: 0, cancelledAt: at };
const held = { observationId: "o1", text: "[dojo:check] Ran lesson checks.", heldAt: at };
const message: EveDelivery = { kind: "message", text: "Hello" };

/** A learner workspace whose Sensei host is registered with the host port; its records are read and written through the agent runtime */
async function workspace() {
  // A stand-in Eve host: a settle reads the conversation for the learner's evidence
  const eve = await fakeEve();
  cleanups.push(eve.close);
  const fixture = kataWorkspace(roots, { baseUrl: eve.url });
  cleanups.push(fixture.cleanup);
  await fixture.local.connect(fixture.workspaceId, { agent: "codex", persona: "sensei" });
  // An interactive course's conversation: no write guard is involved
  const save = async (lifecycle?: Partial<SessionLifecycle>) => {
    const session = fixture.record({ courseId: "tour", lessonId: undefined, ...(lifecycle ? { lifecycle: { status: "idle", updatedAt: "2026-11-04T00:00:00.000Z", ...lifecycle } } : {}) });
    await fixture.local.sessions.save(fixture.workspaceId, session);
    return session;
  };
  const get = async (id: string) => (await fixture.local.sessions.get(fixture.workspaceId, id))!;
  return { ...fixture, save, get };
}

describe("the session lifecycle the persona host reports", () => {
  it.each<[string, Partial<SessionLifecycle>, string, unknown, SessionLifecycle]>([
    ["turn.paused: a working turn pauses with its turn", { status: "working" }, "turn.paused", { turnId: "turn_3", awaiting: ["q1"] },
      { status: "paused", turnId: "turn_3", updatedAt: expect.any(String) }],
    ["turn.settled: a working turn becomes idle, clearing its turn and pending begin", { status: "working", turnId: "t1", beginPending: begin }, "turn.settled",
      { turnId: "t1", outcome: "completed" }, { status: "idle", updatedAt: expect.any(String) }],
    ["turn.settled: a paused turn becomes idle, clearing its turn and pending begin", { status: "paused", turnId: "t1", beginPending: begin }, "turn.settled",
      { turnId: "t1", outcome: "completed" }, { status: "idle", updatedAt: expect.any(String) }],
    ["turn.settled: a begin cancelled after a leave keeps its pending begin", { status: "working", beginPending: cancelledBegin }, "turn.settled",
      { turnId: "t1", outcome: "cancelled" }, { status: "idle", beginPending: cancelledBegin, updatedAt: expect.any(String) }],
    ["turn.settled: a completed settle clears a cancelled begin", { status: "working", beginPending: cancelledBegin }, "turn.settled",
      { turnId: "t1", outcome: "completed" }, { status: "idle", updatedAt: expect.any(String) }],
    ["turn.settled: a cancelled settle clears a begin no leave cancelled", { status: "working", beginPending: begin }, "turn.settled",
      { turnId: "t1", outcome: "cancelled" }, { status: "idle", updatedAt: expect.any(String) }],
    ["turn.settled: an interrupted record stays interrupted", { status: "interrupted", interruptedAt: at, interruptedTurnId: "t1" }, "turn.settled",
      { turnId: "t1", outcome: "failed" }, { status: "interrupted", interruptedAt: at, interruptedTurnId: "t1", updatedAt: "2026-11-04T00:00:00.000Z" }],
    ["resume.failed: the status stays and resumeFailedAt marks the record unusable", { status: "working" }, "resume.failed",
      { sessionId: "s1", agent: "codex", message: "gone", at }, { status: "working", resumeFailedAt: expect.any(String), updatedAt: expect.any(String) }],
  ])("%s", async (_name, before, method, input, after) => {
    const { save, get, call } = await workspace();
    const session = await save(before);
    expect((await call(method, session.id, input)).status).toBe(200);
    expect((await get(session.id)).lifecycle).toEqual(after);
  });

  it("session.ended: any status ends at idle, dropping a held report", async () => {
    const { save, get, call } = await workspace();
    for (const status of ["idle", "working", "paused"] as const) {
      const session = await save({ status, heldReport: held });
      expect((await call("session.ended", session.id, { outcome: "completed" })).status).toBe(200);
      expect(await get(session.id)).toMatchObject({ endedAt: expect.any(String), lifecycle: { status: "idle", updatedAt: expect.any(String) } });
      expect((await get(session.id)).lifecycle).not.toHaveProperty("heldReport");
    }
  });
});

describe("the session lifecycle around a delivery", () => {
  it.each<[string, Partial<SessionLifecycle>, Partial<SessionLifecycle>]>([
    ["an idle conversation starts working", { status: "idle" }, { status: "working" }],
    ["a paused one works on its turn", { status: "paused", turnId: "t1" }, { status: "working", turnId: "t1" }],
    ["a working one stays working, marked changed", { status: "working" }, { status: "working" }],
    ["an interrupted one continues, its interrupted turn still refused", { status: "interrupted", interruptedAt: at, interruptedTurnId: "t1" },
      { status: "working", interruptedTurnId: "t1" }],
  ])("before a delivery, %s", async (_name, before, after) => {
    const { save, get, local, workspaceId } = await workspace();
    const session = await save(before);
    await local.deliveries!.before(workspaceId, session, message);
    const lifecycle = (await get(session.id)).lifecycle!;
    expect(lifecycle).toEqual({ ...after, updatedAt: expect.any(String) });
    expect(lifecycle.updatedAt).not.toBe("2026-11-04T00:00:00.000Z");
  });

  it("a rejected delivery restores the status before it; an accepted one stays working until its turn reports", async () => {
    const { save, get, local, workspaceId } = await workspace();
    const session = await save({ status: "paused", turnId: "turn_1" });
    const rejected = await local.deliveries!.before(workspaceId, session, message);
    expect((await get(session.id)).lifecycle).toMatchObject({ status: "working" });
    await local.deliveries!.after(workspaceId, session, message, { handle: rejected, status: 409 });
    expect((await get(session.id)).lifecycle).toMatchObject({ status: "paused", turnId: "turn_1" });
    await local.deliveries!.after(workspaceId, session, message, { handle: await local.deliveries!.before(workspaceId, session, message), status: 202 });
    expect((await get(session.id)).lifecycle).toMatchObject({ status: "working" });
  });

  it("a rejection that arrives after the turn settled leaves the record idle", async () => {
    const { save, get, local, workspaceId, call } = await workspace();
    const session = await save({ status: "paused", turnId: "turn_1" });
    const handle = await local.deliveries!.before(workspaceId, session, message);
    await call("turn.settled", session.id, { turnId: "turn_1", outcome: "completed" });
    await local.deliveries!.after(workspaceId, session, message, { handle, status: 409 });
    expect((await get(session.id)).lifecycle).toEqual({ status: "idle", updatedAt: expect.any(String) });
  });

  it("keeps the first untagged message as firstMessage, collapsed to at most 80 characters, and never replaces it", async () => {
    const { save, get, local, workspaceId } = await workspace();
    const session = await save();
    const deliver = (delivery: EveDelivery) => local.deliveries!.before(workspaceId, session, delivery);
    for (const delivery of [{ kind: "message", text: "[dojo:begin] Begin the lesson." }, { kind: "answer" }, { kind: "message", text: "   " }] as EveDelivery[]) await deliver(delivery);
    expect((await get(session.id)).firstMessage).toBeUndefined();
    const long = `Outline   a course\n about ${"recursion ".repeat(12)}`;
    await deliver({ kind: "message", text: long });
    const kept = (await get(session.id)).firstMessage;
    expect(kept).toBe("Outline a course about recursion recursion recursion recursion recursion…");
    expect(kept!.length).toBeLessThanOrEqual(80);
    await deliver({ kind: "message", text: "Something else" });
    expect((await get(session.id)).firstMessage).toBe(kept);
    const short = await save();
    await local.deliveries!.before(workspaceId, short, { kind: "message", text: "  Short one.  " });
    expect((await get(short.id)).firstMessage).toBe("Short one.");
  });
});
