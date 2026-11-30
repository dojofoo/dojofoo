import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { switchWorkspaceAgent } from "../hooks/use-workspace-agent";
import { httpError } from "./http-error";

// The narrow integration test of the page's UI server client: the launch-token handshake (launchFetch), the agent
// switch built on it, and how a failed response is read. A stand-in for the UI server answers fetch.

type Reply = { status: number; body: unknown };
let replies: Record<string, Reply[]>;
let requests: Array<{ method: string; url: string; token: string | null }>;

beforeEach(() => {
  // The page keeps its launch token in module memory; a launch-token test imports it afresh, as a freshly loaded page
  vi.resetModules();
  requests = [];
  vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
    requests.push({ method: init?.method ?? "GET", url: input, token: new Headers(init?.headers).get("x-dojofoo-launch-token") });
    const queue = replies[input]!;
    const { status, body } = queue.length > 1 ? queue.shift()! : queue[0]!;
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); });

const tokens = (...values: string[]) => values.map(token => ({ status: 200, body: { token } }));
const refused = { status: 403, body: { error: "launch_token_invalid", message: "This page's launch token is out of date." } };
const launchToken = "/api/control/launch-token";
const select = "/api/v1/workspaces/ws-1/agents/opencode/select";

describe("the launch token", () => {
  it("retries once with a fresh token after 403 launch_token_invalid, then keeps the fresh one", async () => {
    replies = { [launchToken]: tokens("stale", "fresh"), [select]: [refused, { status: 200, body: { id: "opencode" } }] };
    const { launchFetch } = await import("./launch-token");
    const response = await launchFetch(select, { method: "POST" });
    expect(response.status).toBe(200);
    expect(requests.map(({ url, token }) => ({ url, token }))).toEqual([
      { url: launchToken, token: null }, { url: select, token: "stale" },
      { url: launchToken, token: null }, { url: select, token: "fresh" },
    ]);
    await launchFetch(select, { method: "POST" });
    expect(requests.at(-1)).toMatchObject({ url: select, token: "fresh" });
    expect(requests.filter(request => request.url === launchToken)).toHaveLength(2);
  });

  it("throws LaunchTokenError after a second refusal", async () => {
    replies = { [launchToken]: tokens("stale"), [select]: [refused] };
    const { launchFetch, LaunchTokenError } = await import("./launch-token");
    await expect(launchFetch(select, { method: "POST" })).rejects.toBeInstanceOf(LaunchTokenError);
    expect(requests.filter(request => request.url === select)).toHaveLength(2);
  });

  it("does not retry other 403s", async () => {
    replies = { [launchToken]: tokens("current"), [select]: [{ status: 403, body: { error: "origin_forbidden", message: "Same-origin requests only." } }] };
    const { launchFetch } = await import("./launch-token");
    expect((await launchFetch(select, { method: "POST" })).status).toBe(403);
    expect(requests).toHaveLength(2);
  });
});

describe("switching the workspace's agent", () => {
  it("a pick is handed to onSwitched with the switch, once", async () => {
    const pi = "/api/v1/workspaces/ws-1/agents/pi/select";
    replies = { [launchToken]: tokens("token"), [pi]: [{ status: 200, body: { id: "pi", name: "Pi", selected: true, status: "stopped" } }] };
    const onSwitched = vi.fn();
    await switchWorkspaceAgent("ws-1", "pi", { id: "pi-conversation", readOnly: false }, onSwitched);
    expect(onSwitched).toHaveBeenCalledTimes(1);
    expect(onSwitched).toHaveBeenCalledWith("pi", { id: "pi-conversation", readOnly: false });
    expect(requests.filter(request => request.method === "POST")).toEqual([{ method: "POST", url: pi, token: "token" }]);
  });

  it("a refused switch hands nothing to the page and says why", async () => {
    const cursor = "/api/v1/workspaces/ws-1/agents/cursor/select";
    replies = { [launchToken]: tokens("token"), [cursor]: [{ status: 409, body: { error: "agent_not_offered", message: "Cursor isn't available yet. Choose another coding agent." } }] };
    const onSwitched = vi.fn();
    await expect(switchWorkspaceAgent("ws-1", "cursor", { id: "old", readOnly: true }, onSwitched)).rejects.toThrow("Cursor isn't available yet.");
    expect(onSwitched).not.toHaveBeenCalled();
  });
});

describe("a failed response", () => {
  it.each([
    ['{"error":"History temporarily unavailable"}', "History temporarily unavailable"],
    ['{"message":"Session unavailable"}', "Session unavailable"],
    ['{"error":"agent_failed","message":"The coding agent could not start"}', "The coding agent could not start"],
    ["Internal Server Error", "Internal Server Error"],
    ["", "Request failed (503)."],
    ['{"error":{"code":"unavailable"}}', '{"error":{"code":"unavailable"}}'],
  ])("keeps the server's evidence without a secondary JSON error: %s", async (body, message) => {
    expect((await httpError(new Response(body, { status: 503 }))).message).toBe(message);
  });
});
