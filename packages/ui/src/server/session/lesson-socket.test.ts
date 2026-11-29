import { execFile } from "node:child_process";
import { writeFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as preparation from "@dojofoo/config/project-preparation";
import { senseiTurn } from "../lesson/instructions";
import { kataWorkspace, removeRoots } from "../agent-session/test-kata.fixture";
import { createLessonSocket } from "./lesson-socket";

vi.mock("node:child_process", async importOriginal => {
  const actual = await importOriginal<typeof import("node:child_process")>();
  return { ...actual, execFile: vi.fn(actual.execFile) };
});
const roots: string[] = [];
const cleanups: Array<() => void> = [];
afterEach(() => { for (const cleanup of cleanups.splice(0)) cleanup(); vi.restoreAllMocks(); vi.unstubAllEnvs(); removeRoots(roots); });

type Sent = { id?: unknown; method?: string; params?: Record<string, unknown>; result?: unknown; error?: unknown };
type Test = { name: string; status: "passed" | "failed" };

/** The CLI's JSON check report, once per check, in order */
function cliReports(...reports: Test[][]) {
  vi.spyOn(preparation, "prepareWorkspace").mockResolvedValue(undefined as never);
  for (const tests of reports) {
    const failed = tests.filter(test => test.status === "failed").length;
    vi.mocked(execFile).mockImplementationOnce(((_command: string, _args: string[], _options: unknown, done: (error: null, stdout: string) => void) => {
      done(null, JSON.stringify({ total: tests.length, passed: tests.length - failed, failed, tests, error: null }));
      return {};
    }) as never);
  }
}

function setup() {
  const workspace = kataWorkspace(roots, { baseUrl: "http://127.0.0.1:9" });
  cleanups.push(workspace.cleanup);
  const socket = createLessonSocket({ runtime: workspace.local });
  let id = 0;
  const peer = (query: string) => {
    const sent: Sent[] = [];
    return { id: `peer-${++id}`, request: new Request(`http://127.0.0.1:4567/api/session?${query}`), peers: [], sent,
      send: (data: string) => { sent.push(JSON.parse(data)); } };
  };
  const page = `workspace=${encodeURIComponent(workspace.workspaceId)}&course=starter&lesson=001-first`;
  const check = (tab: ReturnType<typeof peer>, requestId: string | number) => socket.message(tab, JSON.stringify({ jsonrpc: "2.0", id: requestId, method: "lesson.check",
    params: { courseId: "starter", lessonId: "001-first" } }));
  return { ...workspace, socket, peer, page, check };
}

describe("the lesson socket", () => {
  it("the upgrade refuses a foreign Origin and a request without a workspace and course", () => {
    const { socket, page } = setup();
    const refused = (url: string, origin?: string) => {
      try { socket.upgrade(new Request(url, origin ? { headers: { origin } } : {})); return undefined; }
      catch (response) { return (response as Response).status; }
    };
    expect(refused(`http://127.0.0.1:4567/api/session?${page}`, "http://evil.example")).toBe(403);
    expect(refused("http://127.0.0.1:4567/api/session?course=starter")).toBe(400);
    expect(refused("http://127.0.0.1:4567/api/session?workspace=w1&lesson=001-first")).toBe(400);
    expect(refused("http://127.0.0.1:4567/api/session")).toBe(400);
    expect(refused(`http://127.0.0.1:4567/api/session?${page}`, "http://127.0.0.1:4567")).toBeUndefined();
  });

  it("answers requests it can't serve with JSON-RPC errors, and a notification it can't serve with nothing", async () => {
    const { socket, peer, page } = setup();
    const tab = peer(page);
    await socket.open(tab);
    expect(tab.sent).toEqual([{ jsonrpc: "2.0", method: "session.snapshot", params: {} }]);
    for (const message of [
      { jsonrpc: "2.0", id: 3, method: "lesson.unknown", params: {} },
      { jsonrpc: "2.0", id: 4, method: "lesson.check", params: { courseId: "starter" } },
      { jsonrpc: "1.0", id: 5, method: "lesson.check" },
      { jsonrpc: "2.0", method: "lesson.unknown" },
    ]) await socket.message(tab, JSON.stringify(message));
    expect(tab.sent.slice(1)).toEqual([
      { jsonrpc: "2.0", id: 3, error: { code: -32_601, message: "Unknown method: lesson.unknown" } },
      { jsonrpc: "2.0", id: 4, error: { code: -32_000, message: "A course and lesson are required" } },
      { jsonrpc: "2.0", id: null, error: { code: -32_000, message: "Invalid JSON-RPC request" } },
    ]);
    socket.close(tab);
  });

  it("a check over the socket reaches the lifecycle as a report", async () => {
    const { socket, peer, page, record, local, workspaceId, check } = setup();
    const session = record({ lifecycle: { status: "working", updatedAt: new Date().toISOString() } });
    await local.sessions.save(workspaceId, session);
    cliReports([{ name: "a", status: "failed" }, { name: "b", status: "failed" }]);
    const tab = peer(page);
    await socket.open(tab);
    await check(tab, 1);
    const methods = tab.sent.map(message => message.method ?? "result");
    expect(methods).toEqual(["session.snapshot", "lesson.check.started", "lesson.check.test", "lesson.check.test", "lesson.check.completed", "result", "lesson.check.report"]);
    expect(tab.sent.find(message => message.id === 1)).toMatchObject({ jsonrpc: "2.0", result: { passed: 0, failed: 2, total: 2, complete: false } });
    expect(tab.sent.at(-1)).toMatchObject({ params: { state: "held" } });
    expect((await local.sessions.get(workspaceId, session.id))?.lifecycle?.heldReport).toMatchObject({ text: expect.stringContaining("[dojo:check] Ran lesson checks.") });
  });

  it("the report tells Sensei which check situation it is, from TURNS.md", async () => {
    const { socket, peer, page, record, local, workspaceId, check } = setup();
    const session = record({ lifecycle: { status: "working", updatedAt: new Date().toISOString() } });
    await local.sessions.save(workspaceId, session);
    const tab = peer(page);
    await socket.open(tab);
    const failing = (name: string): Test[] => [{ name, status: "failed" }];
    // Each check runs on the lesson file as the scaffold wrote it; only the CLI's verdict changes
    const situations: Array<[string, Test[], number, string]> = [
      ["the first check, a change from no earlier check", failing("a"), 1, senseiTurn("check-changed")],
      ["the same failure on unchanged code", failing("a"), 2, senseiTurn("check-unchanged-again")],
      ["the same failure a third time", failing("a"), 3, senseiTurn("check-repeated", { attempt: "3" })],
      ["another failure on unchanged code", failing("b"), 1, senseiTurn("check-unchanged")],
      ["a passing check", [{ name: "b", status: "passed" }], 1, senseiTurn("check-passed")],
    ];
    cliReports(...situations.map(([, tests]) => tests));
    for (const [situation, , attempt, step] of situations) {
      await check(tab, situation);
      const text = (await local.sessions.get(workspaceId, session.id))?.lifecycle?.heldReport?.text ?? "";
      const [heading, body] = text.split("\n\n");
      expect(heading, situation).toBe("[dojo:check] Ran lesson checks.");
      expect(JSON.parse(body!), situation).toMatchObject({ attempt, instruction: `${senseiTurn("check-base")} ${step}` });
    }
    // TURNS.md's slot is filled with the attempt count
    expect(senseiTurn("check-repeated", { attempt: "3" })).toBe("The same failing check has run 3 times without a code change. Offer help that "
      + "addresses the gap: a useful observation, explanation, source or different example. Let the learner choose the edit.");
    socket.close(tab);
  });

  it("a check's notifications carry its request's id, so the page that asked tells them from Sensei's", async () => {
    const { socket, peer, page, check } = setup();
    cliReports([{ name: "a", status: "passed" }]);
    const tab = peer(page);
    const other = peer(page);
    // Another lesson's page sees none of it
    const elsewhere = peer(page.replace("001-first", "002-second"));
    await socket.open(elsewhere);
    await socket.open(tab);
    await socket.open(other);
    await check(tab, "check-1");
    // Every tab of the lesson sees the check, and each notification names the request it belongs to
    for (const sent of [tab.sent, other.sent]) {
      const checks = sent.filter(message => /^lesson\.check\.(started|test|completed)$/u.test(message.method ?? ""));
      expect(checks.map(message => [message.method, message.params?.checkId])).toEqual([
        ["lesson.check.started", "check-1"], ["lesson.check.test", "check-1"], ["lesson.check.completed", "check-1"]]);
    }
    expect(elsewhere.sent.filter(message => message.method?.startsWith("lesson.check"))).toEqual([]);
    socket.close(tab);
    socket.close(other);
    socket.close(elsewhere);
  });

  it("a check that fails tells the page it stopped, then answers the request with the error", async () => {
    const { socket, peer, page, check } = setup();
    vi.spyOn(preparation, "prepareWorkspace").mockRejectedValue(new Error("Course setup failed"));
    const tab = peer(page);
    await socket.open(tab);
    await check(tab, 2);
    expect(tab.sent.slice(1)).toEqual([
      { jsonrpc: "2.0", method: "lesson.check.started", params: { courseId: "starter", lessonId: "001-first", checkId: 2 } },
      { jsonrpc: "2.0", method: "lesson.check.failed", params: { courseId: "starter", lessonId: "001-first", checkId: 2 } },
      { jsonrpc: "2.0", id: 2, error: { code: -32_000, message: "Course setup failed" } },
    ]);
    // The check waited for the setup: the CLI never ran
    expect(vi.mocked(execFile).mock.calls.filter(call => (call[1] as string[]).includes("--check"))).toEqual([]);
    socket.close(tab);
  });

  it("a guard violation raised while no socket was open is sent once when the lesson's socket opens", async () => {
    const { workspaceId, socket, peer, page, record, local, file, call } = setup();
    const session = record();
    await local.sessions.save(workspaceId, session);
    // The host registers with the host port; no page is open, so the violation waits as a notice
    await local.connect(workspaceId, { agent: "codex", persona: "sensei" });
    await local.deliveries!.before(workspaceId, session, { kind: "message", text: "Hello" });
    writeFileSync(file, "native write\n");
    await call("turn.settled", session.id, { turnId: "t1", outcome: "completed" });
    const first = peer(page);
    await socket.open(first);
    expect(first.sent.filter(message => message.method === "guard.violation")).toEqual([
      expect.objectContaining({ params: expect.objectContaining({ sessionId: session.id, turnId: "t1", paths: ["katas/001-first/solution.ts"], action: "restored" }) })]);
    socket.close(first);
    const second = peer(page);
    await socket.open(second);
    expect(second.sent.filter(message => message.method === "guard.violation")).toEqual([]);
    socket.close(second);
  });
});
