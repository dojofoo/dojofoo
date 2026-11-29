import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { observeWorkspacePath, setWorkspaceKind } from "@dojofoo/config/local-state";
import type { SessionLifecycle } from "@dojofoo/harness/api";
import { createLocalAgentRuntime } from "../agent-api";
import { authoringWatchers } from "../authoring-watch";
import { createLessonSocket } from "../session/lesson-socket";
import { kataWorkspace, removeRoots } from "./test-kata.fixture";
import { fakeEve } from "./test-eve.fixture";

const roots: string[] = [];
const cleanups: Array<() => unknown> = [];
afterEach(async () => {
  vi.useRealTimers();
  for (const cleanup of cleanups.splice(0)) await cleanup();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  removeRoots(roots);
});

async function setup(options: Parameters<typeof fakeEve>[0] = {}) {
  const eve = await fakeEve(options);
  cleanups.push(eve.close);
  const workspace = kataWorkspace(roots, { baseUrl: eve.url });
  cleanups.push(workspace.cleanup);
  // Leave timers are real 30-second timers, advanced by the test
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
  await workspace.local.connect(workspace.workspaceId, { agent: "codex", persona: "sensei" });
  const socket = createLessonSocket({ runtime: workspace.local });
  let peers = 0;
  /** A browser tab's socket for a lesson page, or for an interactive course's page */
  const tab = (courseId: string, lessonId?: string) => {
    const query = new URLSearchParams({ workspace: workspace.workspaceId, course: courseId, ...(lessonId ? { lesson: lessonId } : {}) });
    const peer = { id: `peer-${++peers}`, request: new Request(`http://127.0.0.1:4567/api/session?${query}`), peers: [], send: vi.fn() };
    return { open: () => socket.open(peer), close: () => socket.close(peer) };
  };
  const save = async (lifecycle: Partial<SessionLifecycle>, overrides: Parameters<typeof workspace.record>[0] = {}) => {
    const record = workspace.record({ ...overrides, lifecycle: { status: "idle", updatedAt: new Date().toISOString(), ...lifecycle } });
    await workspace.local.sessions.save(workspace.workspaceId, record);
    return record;
  };
  const lifecycleOf = async (id: string) => (await workspace.local.sessions.get(workspace.workspaceId, id))?.lifecycle;
  return { ...workspace, eve, tab, save, lifecycleOf };
}
const settle = () => vi.waitFor(() => undefined);

describe("leaving a page", () => {
  it("a paused question is cancelled 30 s after the lesson's last socket closes", async () => {
    const { eve, tab, save } = await setup();
    const paused = await save({ status: "paused", turnId: "turn_7" });
    const first = tab("starter", "001-first");
    await first.open();
    first.close();
    await vi.advanceTimersByTimeAsync(29_000);
    expect(eve.cancels).toEqual([]);
    await vi.advanceTimersByTimeAsync(1_500);
    await vi.waitFor(() => expect(eve.cancels).toEqual([{ sessionId: paused.id, body: { turnId: "turn_7" } }]));
  });

  it("a reconnect within 30 s keeps it", async () => {
    const { eve, tab, save } = await setup();
    await save({ status: "paused", turnId: "turn_7" });
    const first = tab("starter", "001-first");
    await first.open();
    first.close();
    await vi.advanceTimersByTimeAsync(20_000);
    await tab("starter", "001-first").open();
    await vi.advanceTimersByTimeAsync(40_000);
    await settle();
    expect(eve.cancels).toEqual([]);
  });

  it("two tabs on one lesson count as one page", async () => {
    const { eve, tab, save } = await setup();
    const paused = await save({ status: "paused", turnId: "turn_7" });
    const [one, two] = [tab("starter", "001-first"), tab("starter", "001-first")];
    await one.open();
    await two.open();
    one.close();
    await vi.advanceTimersByTimeAsync(40_000);
    expect(eve.cancels).toEqual([]);
    // The last tab closing starts the 30-second leave
    two.close();
    await vi.advanceTimersByTimeAsync(29_000);
    expect(eve.cancels).toEqual([]);
    await vi.advanceTimersByTimeAsync(1_500);
    await vi.waitFor(() => expect(eve.cancels).toEqual([{ sessionId: paused.id, body: { turnId: "turn_7" } }]));
  });

  it("opening another lesson leaves the first at once", async () => {
    const { eve, tab, save } = await setup();
    const paused = await save({ status: "paused", turnId: "turn_7" });
    await tab("starter", "001-first").open();
    await tab("starter", "002-second").open();
    expect(eve.cancels).toEqual([{ sessionId: paused.id, body: { turnId: "turn_7" } }]);
  });

  it("an interactive course page is left the same way", async () => {
    const { eve, tab, save } = await setup();
    const tour = await save({ status: "paused", turnId: "turn_3" }, { courseId: "tour", lessonId: undefined });
    await tab("tour").open();
    await tab("starter", "001-first").open();
    expect(eve.cancels).toEqual([{ sessionId: tour.id, body: { turnId: "turn_3" } }]);
  });

  it("a working begin is cancelled on leave and resent with a new key on return", async () => {
    const { eve, tab, save, local, workspaceId, call, lifecycleOf } = await setup();
    const begin = await save({ status: "working" });
    await local.sessions.save(workspaceId, { ...begin, lifecycle: { ...begin.lifecycle!, beginPending: { idempotencyKey: `begin:${begin.id}:0`, sentAt: new Date().toISOString(), attempt: 0 } } });
    await tab("starter", "001-first").open();
    await tab("starter", "002-second").open();
    expect(eve.cancels).toEqual([{ sessionId: begin.id, body: {} }]);
    expect((await lifecycleOf(begin.id))?.beginPending?.cancelledAt).toEqual(expect.any(String));
    // The hook reports the cancelled begin; the next open resends it with the next attempt's key
    expect((await call("turn.settled", begin.id, { turnId: "turn_0", outcome: "cancelled" })).status).toBe(200);
    vi.useRealTimers();
    await local.sessions.openDefault(workspaceId, { course: "starter", lesson: "001-first" });
    expect(eve.messages.map(message => message.body.idempotencyKey)).toEqual([`begin:${begin.id}:1`]);
    const resent = (await lifecycleOf(begin.id))?.beginPending;
    expect(resent).toMatchObject({ idempotencyKey: `begin:${begin.id}:1`, attempt: 1 });
    expect(resent).not.toHaveProperty("cancelledAt");
  });

  it("an ordinary working turn on a left page runs until it settles, keeping its held report", async () => {
    const { eve, tab, save, lifecycleOf } = await setup();
    const working = await save({ status: "working", heldReport: { observationId: "o1", text: "[dojo:check] Ran lesson checks.", heldAt: new Date().toISOString() } });
    await tab("starter", "001-first").open();
    await tab("starter", "002-second").open();
    await vi.advanceTimersByTimeAsync(40_000);
    expect(eve.cancels).toEqual([]);
    expect(await lifecycleOf(working.id)).toMatchObject({ status: "working", heldReport: { observationId: "o1" } });
  });

  it("evaluation-trial workspaces are never left", async () => {
    const { eve, tab, save, workspaceId } = await setup();
    setWorkspaceKind(workspaceId, "evaluation-trial");
    await save({ status: "paused", turnId: "turn_7" });
    const first = tab("starter", "001-first");
    await first.open();
    await tab("starter", "002-second").open();
    first.close();
    await vi.advanceTimersByTimeAsync(40_000);
    expect(eve.cancels).toEqual([]);
  });

  it("after a host restart a paused record whose page has no socket is cancelled 30 s after the host is ready", async () => {
    const { eve, save, local, workspaceId } = await setup();
    const paused = await save({ status: "paused", turnId: "turn_0" });
    await local.stop(workspaceId, "codex");
    await local.connect(workspaceId, { agent: "codex", persona: "sensei" });
    await vi.advanceTimersByTimeAsync(29_000);
    expect(eve.cancels).toEqual([]);
    await vi.advanceTimersByTimeAsync(1_500);
    await vi.waitFor(() => expect(eve.cancels).toEqual([{ sessionId: paused.id, body: { turnId: "turn_0" } }]));
  });

  it("the leave transition is applied before Eve's cancel is sent", async () => {
    const seen: unknown[] = [];
    let lifecycleOf: (id: string) => Promise<SessionLifecycle | undefined> = async () => undefined;
    const workspace = await setup({ onCancel: async sessionId => { seen.push(await lifecycleOf(sessionId)); } });
    lifecycleOf = workspace.lifecycleOf;
    await workspace.save({ status: "paused", turnId: "turn_7", heldReport: { observationId: "o1", text: "[dojo:check] Ran lesson checks.", heldAt: new Date().toISOString() } });
    await workspace.tab("starter", "001-first").open();
    await workspace.tab("starter", "002-second").open();
    expect(workspace.eve.cancels).toHaveLength(1);
    expect(seen).toEqual([expect.not.objectContaining({ heldReport: expect.anything() })]);
    expect(seen[0]).toMatchObject({ status: "paused", turnId: "turn_7" });
  });
});

it("a draft's paused Kyoshi turn is cancelled 30 s after its last authoring socket closes", async () => {
  const eve = await fakeEve();
  cleanups.push(eve.close);
  const draft = mkdtempSync(join(tmpdir(), "dojo-draft-leave-"));
  const stateHome = mkdtempSync(join(tmpdir(), "dojo-draft-leave-home-"));
  roots.push(draft, stateHome);
  mkdirSync(resolve(draft, ".dojo"), { recursive: true });
  writeFileSync(resolve(draft, "dojo.yaml"), "name: draft\nversion: 1.0.0\ndescription: Draft\nkatas: []\n");
  writeFileSync(resolve(draft, ".dojo/runtimes.json"), JSON.stringify({ agent: "codex" }));
  const workspaceId = observeWorkspacePath(draft, { stateHome, kind: "draft" });
  const local = createLocalAgentRuntime({ state: { stateHome }, runtime: async () => ({ start: async () => ({ url: eve.url, secret: "d".repeat(64) }), close: async () => {} }) });
  await local.connect(workspaceId, { agent: "codex", persona: "kyoshi" });
  cleanups.unshift(() => local.stop(workspaceId, "codex"));
  await local.sessions.save(workspaceId, { id: "k-paused", agent: "codex", persona: "kyoshi", createdAt: new Date().toISOString(), revision: 0,
    lifecycle: { status: "paused", turnId: "turn_4", updatedAt: new Date().toISOString() } });
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
  // The authoring changes socket (server/routes/api/authoring/changes.ts) subscribes to the draft while it is open
  const stop = authoringWatchers.subscribe(draft, () => {});
  await stop();
  await vi.advanceTimersByTimeAsync(29_000);
  expect(eve.cancels).toEqual([]);
  await vi.advanceTimersByTimeAsync(1_500);
  await vi.waitFor(() => expect(eve.cancels).toEqual([{ sessionId: "k-paused", body: { turnId: "turn_4" } }]));
  // A socket that opens again within the bound keeps a later pause
  const again = authoringWatchers.subscribe(draft, () => {});
  await again();
  const reopened = authoringWatchers.subscribe(draft, () => {});
  await vi.advanceTimersByTimeAsync(40_000);
  expect(eve.cancels).toHaveLength(1);
  await reopened();
});
