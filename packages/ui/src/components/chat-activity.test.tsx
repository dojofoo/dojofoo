import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { StreamedChatMessage } from "../routes";
import { AssistantResponse } from "./chat/assistant-response";
import type { UIMessage } from "@tanstack/ai-react";

const renderResponse = (messages: UIMessage[]) => renderToStaticMarkup(<AssistantResponse messages={messages} streaming={false}
  renderMessage={(message, streaming) => <StreamedChatMessage message={message} streaming={streaming} fragments={{}} workspaceId="fixture" />} />);

it("never groups assistant activity across a student's response", () => {
  const html = renderResponse([
    { id: "before", role: "assistant", parts: [{ type: "thinking", content: "Prepare question" }] },
    { id: "student", role: "user", parts: [{ type: "text", content: "Review" }] },
    { id: "after", role: "assistant", parts: [{ type: "thinking", content: "Review answer" }] },
  ]);
  expect(html.match(/aria-label="Activity details"/g)).toHaveLength(2);
  expect(html.indexOf("Prepare question")).toBeLessThan(html.indexOf(">Review<"));
  expect(html.indexOf(">Review<")).toBeLessThan(html.indexOf("Review answer"));
});

it("groups reasoning and tools across message IDs, with replies as boundaries", () => {
  const messages: UIMessage[] = [
    { id: "reasoning-a", role: "assistant", parts: [{ type: "thinking", content: "Inspect course" }] },
    { id: "reasoning-a2", role: "assistant", parts: [{ type: "thinking", content: "Identify prerequisites" }] },
    { id: "tool-a", role: "assistant", parts: [{ type: "tool-call", id: "read", name: "read_file", arguments: "{}", state: "complete", output: "Loaded" }] },
    { id: "reasoning-b", role: "assistant", parts: [{ type: "thinking", content: "Check lesson" }] },
    { id: "reply", role: "assistant", parts: [{ type: "text", content: "Try a new input." }] },
    { id: "reasoning-c", role: "assistant", parts: [{ type: "thinking", content: "Review new evidence" }] },
  ];
  const original = JSON.stringify(messages);
  const html = renderResponse(messages);
  // The reply splits the activity into two finished groups: the tools' and the later reasoning's
  expect(html.match(/aria-label="Activity details"/g)).toHaveLength(2);
  expect(html).toContain(">Worked<");
  expect(html).toContain(">Thought<");
  expect(html.indexOf("Inspect course")).toBeLessThan(html.indexOf("read_file"));
  expect(html.indexOf("read_file")).toBeLessThan(html.indexOf("Check lesson"));
  expect(html.indexOf("Check lesson")).toBeLessThan(html.indexOf("Try a new input."));
  expect(html.indexOf("Try a new input.")).toBeLessThan(html.indexOf("Review new evidence"));
  expect(JSON.stringify(messages)).toBe(original);
});

it("keeps historical reasoning, tools and replies in order; only the tail thinks", () => {
  const html = renderToStaticMarkup(<StreamedChatMessage fragments={{}} workspaceId="fixture" streaming message={{
    id: "turn", role: "assistant", parts: [
      { type: "thinking", content: "Inspect course" },
      { type: "tool-call", id: "read", name: "read_file", arguments: '{"path":"DOJO.md"}', input: { path: "DOJO.md" }, state: "complete", output: "Course loaded" },
      { type: "text", content: "Ready to begin." },
      { type: "thinking", content: "Inspect lesson" },
    ],
  }} />);
  expect(html.indexOf("Inspect course")).toBeLessThan(html.indexOf("read_file"));
  expect(html.indexOf("read_file")).toBeLessThan(html.indexOf("Ready to begin."));
  expect(html.indexOf("Ready to begin.")).toBeLessThan(html.indexOf("Inspect lesson"));
  expect(html.match(/aria-label="Activity details"/g)).toHaveLength(2);
  expect(html).toContain(">Worked<");
  expect(html.match(/>Thinking</g)).toHaveLength(1);
  expect(html).toContain('aria-expanded="false"');
});

// While a tool runs, the activity title says what the agent is doing, from the tool's contract
it.each([
  ["edit_file", { path: "src/001/SENSEI.md" }, "Teaching sensei"],
  ["write", { filePath: "src/001/SENSEI.mdx" }, "Teaching sensei"],
  ["functions.apply_patch", "*** Update File: src/001/SENSEI.md\n@@", "Teaching sensei"],
  ["apply_patch", { patchText: "*** Add File: src/kata.test.ts\n+test()" }, "Preparing lesson"],
  ["edit_file", { file_path: "src/solution.py" }, "Preparing lesson"],
  ["edit", { filePath: "C:\\course\\kata.test.ts" }, "Preparing lesson"],
  ["custom_tool", { kind: "edit", rawInput: { path: "SENSEI.md" } }, "Teaching sensei"],
  ["read_file", { path: "SENSEI.md" }, "Working"],
  ["run_command", { command: "echo edit SENSEI.md" }, "Working"],
  ["edit_file", { content: "SENSEI.md", path: "README.md" }, "Working"],
  ["edit_file", '{"path":', "Working"],
  ["run_tests", {}, "Testing"],
  ["dojo_lesson_verify", {}, "Testing"],
  ["sleep", { seconds: 10 }, "Waiting"],
  ["unknown", undefined, "Working"],
] as const)("a running %s call is labelled from its tool contract", (name, input, label) => {
  const html = renderToStaticMarkup(<StreamedChatMessage fragments={{}} workspaceId="fixture" streaming message={{ id: "running", role: "assistant",
    parts: [{ type: "tool-call", id: "call", name, arguments: "", input, state: "input-complete" }] } as UIMessage} />);
  expect(html).toContain(`data-text="${label}"`);
});
