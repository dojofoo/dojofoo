import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { test } from "node:test";
import { createPi } from "@ai-sdk/harness-pi";
import { createJustBashSandbox } from "@ai-sdk/sandbox-just-bash";
import { generateText } from "ai";
import { experimental_createHarnessModel } from "@dojofoo/harness/adapters";

// Native history and a host-tool answer across turns and restarts: cli-host.test.mjs (Eve CLI) and pi-local-continuation.test.mjs
test("official Pi compacts its own journal without paid inference", { skip: process.env.EVE_NATIVE_COMPACTION !== "1" }, async () => {
  const requests = [];
  const blockedOrigins = [];
  const server = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    requests.push(JSON.parse(body));
    response.writeHead(200, { "Content-Type": "text/event-stream" });
    const part = { type: "output_text", text: "Ready to teach.", annotations: [] };
    const item = { id: "msg_fixture", type: "message", role: "assistant", status: "completed", content: [part] };
    const result = { id: "resp_fixture", object: "response", created_at: 1, model: "gpt-4o", status: "completed", output: [item],
      usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15, input_tokens_details: { cached_tokens: 0 }, output_tokens_details: { reasoning_tokens: 0 } } };
    const events = [
      { type: "response.created", response: { ...result, status: "in_progress", output: [] } },
      { type: "response.output_item.added", output_index: 0, item: { ...item, status: "in_progress", content: [] } },
      { type: "response.content_part.added", item_id: item.id, output_index: 0, content_index: 0, part: { ...part, text: "" } },
      { type: "response.output_text.delta", item_id: item.id, output_index: 0, content_index: 0, delta: part.text },
      { type: "response.output_text.done", item_id: item.id, output_index: 0, content_index: 0, text: part.text },
      { type: "response.content_part.done", item_id: item.id, output_index: 0, content_index: 0, part },
      { type: "response.output_item.done", output_index: 0, item },
      { type: "response.completed", response: result },
    ];
    for (const [sequence_number, event] of events.entries()) response.write(`event: ${event.type}\ndata: ${JSON.stringify({ ...event, sequence_number })}\n\n`);
    response.end();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (input, options) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    if (url.origin !== baseUrl) {
      blockedOrigins.push(url.origin);
      throw new Error("Non-loopback inference is forbidden in the Pi fixture");
    }
    return originalFetch(input, options);
  };
  const sandboxSession = await createJustBashSandbox().createSession();
  try {
    const harness = createPi({ auth: { OPENAI_API_KEY: "fixture-only", OPENAI_BASE_URL: `${baseUrl}/v1` } });
    const { model } = experimental_createHarnessModel({ harness, model: "openai/gpt-4o", permissionMode: "allow-all" }, { mode: "full", sandboxSession });
    const introduction = "Earlier lesson evidence. ".repeat(4000);
    const first = await generateText({ model, system: "Teach one concept at a time.", prompt: introduction });
    assert.equal(first.text, "Ready to teach.");
    // Exceed Pi's native recent-history window without changing its settings.
    const recent = { role: "user", content: "Recent lesson evidence. ".repeat(4000) };
    const second = await generateText({ model, messages: [
      { role: "user", content: introduction }, ...first.response.messages, recent,
    ] });
    const compacted = await model.experimental_compact({ messages: [
      { role: "user", content: introduction }, ...first.response.messages,
      recent, ...second.response.messages,
      { role: "user", content: "Continue after compaction." },
    ] });
    assert.equal(requests.length, 3, "Pi itself requests the native summary");
    const next = await generateText({ model, system: "Teach one concept at a time.", messages: compacted });
    assert.equal(next.text, "Ready to teach.");
    assert.equal(requests.length, 4);
    const before = first.response.messages.flatMap(message => message.content).find(part => part.providerOptions?.harness).providerOptions.harness;
    const after = next.response.messages.flatMap(message => message.content).find(part => part.providerOptions?.harness).providerOptions.harness;
    assert.equal(before.sessionId, after.sessionId);
    assert.ok(JSON.stringify(requests[3]).includes("Continue after compaction."));
    assert.deepEqual(blockedOrigins, []);
  } catch (error) {
    throw new Error(`Pi fixture failed: ${requests.length} local requests; blocked origins: ${JSON.stringify(blockedOrigins)}`, { cause: error });
  } finally {
    globalThis.fetch = originalFetch;
    await sandboxSession.stop();
    server.closeAllConnections();
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
