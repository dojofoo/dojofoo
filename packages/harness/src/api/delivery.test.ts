import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testRuntime } from "./fixtures";
import { createAgentApi, type Persona } from "./index";

// What the session proxy does with each kind of request to a session's Eve routes. A stand-in Eve host answers every request:
// 202 with a deliveryId to a POST, a body to a GET.
let eve: Server;
let baseUrl: string;
beforeAll(async () => {
  eve = createServer((request, response) => {
    request.resume().on("end", () => {
      if (request.method === "POST") {
        response.writeHead(202, { "content-type": "application/json" });
        response.end(JSON.stringify({ ok: true, deliveryId: "delivery-1" }));
      } else response.end("event: ready\n\n");
    });
  });
  await new Promise<void>(resolve => eve.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${(eve.address() as AddressInfo).port}`;
});
afterAll(async () => { eve.closeAllConnections(); await new Promise(resolve => eve.close(resolve)); });

function session(persona: Persona = "kyoshi") {
  const runtime = testRuntime({ baseUrl });
  runtime.records.push({ id: "wrun_1", agent: "codex", persona, createdAt: "2026-10-01T00:00:00.000Z", revision: 0 });
  const app = createAgentApi(runtime);
  const call = (method: string, suffix: string, body?: unknown) => app.handle(new Request(
    `http://local/api/v1/workspaces/ws-1/sessions/wrun_1/eve/v1/session/wrun_1${suffix}`,
    { method, ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) }) }));
  return { runtime, call };
}

describe("a session's Eve requests", () => {
  it.each([
    ["a message", { message: "Hi", idempotencyKey: "k1" }, { kind: "message", text: "Hi", idempotencyKey: "k1" }],
    ["a tagged message", { message: "[dojo:begin] Begin the lesson." }, { kind: "message", text: "[dojo:begin] Begin the lesson." }],
    ["a message's text parts", { message: [{ type: "text", text: "Explain " }, { type: "file", url: "data:," }, { type: "text", text: "this." }] },
      { kind: "message", text: "Explain this." }],
    ["a message object's parts", { message: { parts: [{ type: "text", text: "From parts" }] } }, { kind: "message", text: "From parts" }],
    ["an answer", { answers: [{ interactionId: "q1", text: "Beginner" }] }, { kind: "answer" }],
    ["a prepare without a body", undefined, undefined],
    ["a prepare with an empty body", {}, undefined],
    ["a body that is neither", { title: "x" }, undefined],
    ["a body that isn't JSON", "not json", undefined],
  ] as const)("%s is told to the runtime before and after Eve answers it, as a delivery only when it is one", async (_name, body, delivery) => {
    const { runtime, call } = session();
    expect((await call("POST", "", body)).status).toBe(202);
    expect(runtime.delivered).toEqual(delivery ? [
      { phase: "before", sessionId: "wrun_1", delivery },
      { phase: "after", sessionId: "wrun_1", delivery, handle: "handle:1", status: 202, deliveryId: "delivery-1" },
    ] : []);
  });

  it.each([
    ["cancel", 202], ["end", 202], ["clear", 409], ["compact", 409], ["unknown", 202],
  ] as const)("a Sensei session's %s control answers %i and is no delivery", async (control, status) => {
    const { runtime, call } = session("sensei");
    expect((await call("POST", `/${control}`, {})).status).toBe(status);
    expect(runtime.delivered).toEqual([]);
  });

  it.each([
    ["the stream", "/stream", 1], ["the session", "", 1], ["another route", "/unknown", 0],
  ] as const)("reading %s counts as presence until its body is read: %i", async (_name, suffix, streams) => {
    const { runtime, call } = session();
    const response = await call("GET", suffix);
    expect(runtime.presence.stream).toBe(streams);
    await response.text();
    expect(runtime.presence).toEqual({ request: 0, stream: 0 });
    expect(runtime.delivered).toEqual([]);
  });
});
