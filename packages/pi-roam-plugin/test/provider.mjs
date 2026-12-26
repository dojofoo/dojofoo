import { createServer } from "node:http";
import { once } from "node:events";

// Exercise the native provider, tool dispatch and transcript without using any account.
export async function testProvider() {
  const calls = [
    ["dojo_context", { action: "practice.map" }],
    ["dojo_a2ui", { version: "1.0", createSurface: {
      surfaceId: "anchors", catalogId: "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json",
      components: [{ id: "root", component: "Text", text: "Rest your index fingers on F and J." }],
    } }],
    ["ask_question", { question: "Can you feel the two raised keys?", options: ["Both keys", "Only one", "Not yet"] }],
  ];
  const draftCalls = [
    ["dojo_draft", {}],
    ["dojo_draft", { file: "../other/README.md" }],
    ["dojo_draft", { file: "README.md" }],
    ["dojo_propose", { file: "README.md", before: "Introduce the course and why these skills matter.", after: "Build a weather station." }],
  ];
  const requests = [];
  const server = createServer(async (req, res) => {
    if (req.method !== "POST") return res.end("{}");
    let body = "";
    for await (const chunk of req) body += chunk;
    const input = JSON.parse(body);
    requests.push(input);
    const turn = input.messages.slice(input.messages.findLastIndex(message => message.role === "user"));
    const index = turn.filter(message => message.role === "tool").length;
    const reply = input.messages.filter(m => m.role === "user").length > 1;
    const authoring = input.tools.some(tool => tool.function.name === "dojo_draft");
    const kata = JSON.stringify(turn[0]).includes("Explain my latest check");
    const verify = JSON.stringify(turn[0]).includes("Test my code");
    const call = verify ? (index === 0 ? ["dojo_lesson_verify", {}] : index === 1 ? ["dojo_lesson_complete", {}] : undefined)
      : kata ? (index ? undefined : ["dojo_context", {}]) : reply ? undefined : (authoring ? draftCalls : calls)[index];
    const delta = call ? { tool_calls: [{ index: 0, id: "call_" + requests.length, type: "function",
      function: { name: call[0], arguments: JSON.stringify(call[1]) } }] } : { content: verify ? "Checked your file." : kata ? "Check received." : authoring ? "Draft suggestion ready." : reply ? "Answer received." : "Course context verified.\n\n- Keep **F** under your left index.\n  - Rest lightly on `J`.\n- Start slowly.\n\n```typescript\nconst practice = \"anchors\";\n```" };
    res.writeHead(200, { "content-type": "text/event-stream" });
    for (const [part, finish_reason] of [[{ role: "assistant" }, null], [delta, null], [{}, call ? "tool_calls" : "stop"]]) {
      res.write("data: " + JSON.stringify({ id: "chatcmpl-demo", object: "chat.completion.chunk", created: Math.floor(Date.now()/1000),
        model: input.model, choices: [{ index: 0, delta: part, finish_reason }] }) + "\n\n");
    }
    res.end("data: [DONE]\n\n");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const config = { providers: { "dojo-test": {
    baseUrl: "http://127.0.0.1:" + server.address().port + "/v1", api: "openai-completions", apiKey: "test",
    models: [{ id: "dojo-test-model", name: "Dojo test model", contextWindow: 128000, maxTokens: 4096 }],
  } } };
  return { requests, config, close: () => server.close() };
}
