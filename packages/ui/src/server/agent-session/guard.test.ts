import { execFile } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Client } from "@dojofoo/harness/client";
import { startEve } from "@dojofoo/harness/api/fixtures";
import type { EveDelivery, SessionRecord } from "@dojofoo/harness/api";
import * as preparation from "@dojofoo/config/project-preparation";
import { app } from "../app";
import { createLessonSocket } from "../session/lesson-socket";
import { guardFor } from "./guard-store";
import { kataWorkspace, removeRoots } from "./test-kata.fixture";

// A check report's turn: the lesson's check runs through the CLI, which answers a failing test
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
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  removeRoots(roots);
});
const message: EveDelivery = { kind: "message", text: "Hello Sensei" };

async function setup() {
  const workspace = kataWorkspace(roots, eve);
  cleanups.push(workspace.cleanup);
  // The Sensei host starts and registers with the host port
  await workspace.local.connect(workspace.workspaceId, { agent: "codex", persona: "sensei" });
  const deliveries = workspace.local.deliveries!;
  // The guard's open windows: no route lists them
  const windows = () => guardFor(workspace.root).list();
  const saveRecord = (record: SessionRecord) => workspace.local.sessions.save(workspace.workspaceId, record);
  const lifecycleOf = async (id: string) => (await workspace.local.sessions.get(workspace.workspaceId, id))?.lifecycle;
  return { ...workspace, deliveries, windows, saveRecord, lifecycleOf };
}

describe("the write guard", () => {
  it("a message to a kata session opens one window per turn and a steering message reuses it", async () => {
    const { workspaceId, deliveries, record, windows, call, saveRecord } = await setup();
    const session = record();
    await saveRecord(session);
    const first = await deliveries.before(workspaceId, session, message) as { opened?: string };
    const steering = await deliveries.before(workspaceId, session, message) as { opened?: string };
    expect(first.opened).toEqual(expect.any(String));
    expect(steering.opened).toBeUndefined();
    await deliveries.after(workspaceId, session, message, { handle: steering, status: 202 });
    await deliveries.after(workspaceId, session, message, { handle: first, status: 202 });
    expect((await windows()).map(window => window.id)).toEqual([first.opened]);
    expect((await call("turn.settled", session.id, { turnId: "t1", outcome: "completed" })).status).toBe(200);
    expect(await windows()).toEqual([]);
    const next = await deliveries.before(workspaceId, session, message) as { opened?: string };
    expect(next.opened).toEqual(expect.any(String));
    expect(next.opened).not.toBe(first.opened);
  });

  it("a rejected delivery discards the window it opened, not one it joined", async () => {
    const { workspaceId, deliveries, record, windows, saveRecord, lifecycleOf } = await setup();
    const session = record();
    await saveRecord(session);
    const first = await deliveries.before(workspaceId, session, message) as { opened?: string };
    const joined = await deliveries.before(workspaceId, session, message);
    await deliveries.after(workspaceId, session, message, { handle: joined, status: 409 });
    expect((await windows()).map(window => window.id)).toEqual([first.opened]);
    await deliveries.after(workspaceId, session, message, { handle: first, status: 409 });
    expect(await windows()).toEqual([]);
    expect((await lifecycleOf(session.id))?.status).toBe("idle");
  });

  it("the settle verify restores a native write and reports the violation", async () => {
    const { workspaceId, deliveries, record, file, call, messages, saveRecord } = await setup();
    const session = record();
    await saveRecord(session);
    await deliveries.before(workspaceId, session, message);
    writeFileSync(file, "native write\n");
    await call("turn.settled", session.id, { turnId: "t1", outcome: "completed" });
    expect(readFileSync(file, "utf8")).toBe("export const answer = 0;\n");
    const violation = messages.find(entry => entry.message.method === "guard.violation");
    expect(violation?.key).toEqual({ workspaceId, courseId: "starter", lessonId: "001-first" });
    expect(violation?.message.params).toMatchObject({ sessionId: session.id, turnId: "t1", courseId: "starter", lessonId: "001-first",
      paths: ["katas/001-first/solution.ts"], action: "restored", quarantined: expect.any(String) });
    expect(readFileSync((violation!.message.params as { quarantined: string }).quarantined, "utf8")).toBe("native write\n");
  });

  it("a learner's save while the turn works is kept", async () => {
    const { workspaceId, deliveries, record, file, call, messages, saveRecord } = await setup();
    const session = record();
    await saveRecord(session);
    await deliveries.before(workspaceId, session, message);
    const saved = await app.request(`/api/workspaces/${workspaceId}/courses/starter/lessons/001-first/files/solution`, { method: "PUT",
      headers: { "content-type": "application/json" }, body: JSON.stringify({ content: "export const answer = 42;\n" }) });
    expect(saved.status).toBe(200);
    await call("turn.settled", session.id, { turnId: "t1", outcome: "completed" });
    expect(readFileSync(file, "utf8")).toBe("export const answer = 42;\n");
    expect(messages.some(entry => entry.message.method === "guard.violation")).toBe(false);
  });

  it("interactive and Kyoshi sessions get no window", async () => {
    const { workspaceId, deliveries, record, windows, saveRecord } = await setup();
    const interactive = record({ courseId: "tour", lessonId: undefined });
    const kyoshi = record({ persona: "kyoshi" });
    const noLesson = record({ lessonId: undefined });
    for (const session of [interactive, kyoshi, noLesson]) {
      await saveRecord(session);
      expect(await deliveries.before(workspaceId, session, message)).not.toHaveProperty("opened");
    }
    expect(await windows()).toEqual([]);
  });

  it("a native write during a check-report turn is restored", async () => {
    const { workspaceId, local, record, file, call, windows, saveRecord, lifecycleOf } = await setup();
    const { session: eveSession } = await new Client({ baseUrl: eve.baseUrl }).sessions.create();
    const session = record({ id: eveSession.id });
    await saveRecord(session);
    // The learner's Check, while the conversation is idle: its report goes to Sensei at once
    vi.spyOn(preparation, "prepareWorkspace").mockResolvedValue(undefined as never);
    vi.mocked(execFile).mockImplementationOnce(((_command: string, _args: string[], _options: unknown, done: (error: null, stdout: string) => void) => {
      done(null, JSON.stringify({ total: 1, passed: 0, failed: 1, tests: [{ name: "answers", status: "failed" }], error: null }));
      return {};
    }) as never);
    const tab = { id: "tab", peers: [], send: () => {}, request: new Request(`http://127.0.0.1:4567/api/session?workspace=${workspaceId}&course=starter&lesson=001-first`) };
    await createLessonSocket({ runtime: local }).message(tab, JSON.stringify({ jsonrpc: "2.0", id: 1, method: "lesson.check", params: { courseId: "starter", lessonId: "001-first" } }));
    expect((await lifecycleOf(session.id))?.sentReport?.deliveryId).toEqual(expect.any(String));
    expect(await windows()).toHaveLength(1);
    expect((await lifecycleOf(session.id))?.status).toBe("working");
    writeFileSync(file, "written during the report\n");
    await call("turn.settled", session.id, { turnId: "t1", outcome: "completed" });
    expect(readFileSync(file, "utf8")).toBe("export const answer = 0;\n");
  }, 60_000);

  it("a write after the pause verify is not restored", async () => {
    const { workspaceId, deliveries, record, file, call, windows, saveRecord } = await setup();
    vi.spyOn(console, "info").mockImplementation(() => {});
    const session = record();
    await saveRecord(session);
    await deliveries.before(workspaceId, session, message);
    await call("turn.paused", session.id, { turnId: "t1", awaiting: ["q1"] });
    expect(await windows()).toEqual([]);
    writeFileSync(file, "written while parked\n");
    await call("turn.settled", session.id, { turnId: "t1", outcome: "completed" });
    expect(readFileSync(file, "utf8")).toBe("written while parked\n");
  });
});
