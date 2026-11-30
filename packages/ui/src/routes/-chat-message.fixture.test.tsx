import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import type { ToolCallPart, UIMessage } from "@tanstack/ai-client";
import { describe, expect, it } from "vitest";
import { StreamedChatMessage } from "./index";
import { eveChatMessages } from "@dojofoo/harness/messages";

// Server rendering shows a fragment's first paint: the real TeachingMarkdown asks the compiler for
// the authored content in an effect, so it shows its preview status until that answers. The component's
// compiled text is checked in the browser by kata-briefing.spec.ts.

const fixture = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../../e2e/fixtures/chat-kitchen-sink.json"), "utf8"),
) as UIMessage[];

describe("TanStack AI UIMessage renderer", () => {
  for (const freeText of [false, true]) it(`renders a replayed Eve answer in its locked question component (freeText=${freeText})`, () => {
    const [message] = eveChatMessages([{ id: "eve-assistant", role: "assistant", parts: [{
      type: "tool", name: "ask_question", label: "Ask a question", kind: "tool", callId: "call-question", stepIndex: 0, input: {}, state: "completed",
      interaction: { interactionId: "request-question", turnId: "turn-1", stepIndex: 0, status: "settled", outcome: "accepted", request: {
        kind: "question", prompt: "Where should we focus?", display: freeText ? "text" : "select",
        options: freeText ? undefined : [{ id: "review", label: "Review" }, { id: "next", label: "Continue" }],
      }, answer: freeText
        ? { interactionId: "request-question", text: "Explain the prerequisites" }
        : { interactionId: "request-question", optionId: "review" } },
    }] }]);
    const html = renderToStaticMarkup(<StreamedChatMessage fragments={{}} message={message} onToolAnswer={async () => undefined} workspaceId="fixture" />);
    expect(html).toContain("Where should we focus?");
    expect(html).toContain('data-disabled="true"');
    if (freeText) expect(html).toContain("Explain the prerequisites");
    else {
      expect(html).toContain("Review");
      expect(html).toContain("Continue");
      expect(html).toContain('data-state="checked"');
    }
  });

  it("renders kitchen-sink message parts in protocol order", () => {
    const html = fixture.map((message) => renderToStaticMarkup(
      <StreamedChatMessage
        fragments={{ "regex-whitespace": "Whitespace runs use the **one-or-more** quantifier." }}
        message={message}
        onToolAnswer={async () => undefined}
        workspaceId="fixture-workspace"
      />,
    )).join("");

    const ordered = [
      "Help me understand this failure.",
      "Thought",
      "Trimming now works",
      "2/3 lesson checks passed",
      "Preparing preview…",
      "All checks pass",
    ];
    let cursor = -1;
    for (const text of ordered) {
      const next = html.indexOf(text);
      expect(next, `expected rendered output to contain ${text}`).toBeGreaterThan(cursor);
      cursor = next;
    }
    expect(html).toContain("Which kind of hint would help?");
    expect(html).not.toContain("Lesson checks · 3/3 passed");
    expect(html).not.toContain("Parameters");
  });

  it("groups reasoning and chained tool calls into one collapsed timeline", () => {
    const message = {
      id: "assistant-tools",
      role: "assistant",
      parts: [
        { type: "thinking", content: "**Inspecting the lesson**", state: "complete" },
        { type: "tool-call", id: "read-1", name: "read_file", state: "complete", input: { path: "KATA.md" }, output: "brief" },
        { type: "tool-result", toolCallId: "read-1", state: "complete", content: "brief" },
        { type: "tool-call", id: "search-1", name: "search_files", state: "complete", input: { path: "src" }, output: ["src/kata.ts"] },
        { type: "tool-result", toolCallId: "search-1", state: "complete", content: "src/kata.ts" },
        { type: "tool-call", id: "check-1", name: "run_command", state: "complete", input: { command: "dojofoo kata --check" }, output: { passed: 3 } },
        { type: "tool-result", toolCallId: "check-1", state: "complete", content: "3 passed" },
      ],
    } as UIMessage;

    const html = renderToStaticMarkup(
      <StreamedChatMessage fragments={{}} message={message} streaming workspaceId="fixture-workspace" />,
    );

    expect(html.match(/aria-label="Activity details"/gu)).toHaveLength(1);
    expect(html).toContain("Inspecting the lesson");
    expect(html).toContain('inert="" aria-hidden="true"');
    expect(html).not.toContain("Parameters &amp; result");
    expect(html.replace(/<style[^>]*>[\s\S]*?<\/style>/gu, "")).not.toContain('aria-expanded="true"');
  });

  it.each([false, true])("retains persisted activity duration (tool=%s)", (tool) => {
    const message = {
      id: "timed-work",
      role: "assistant",
      parts: [tool
        ? { type: "tool-call", id: "timed-tool", name: "read_file", arguments: "{}", state: "complete", durationMs: 3_700 }
        : { type: "thinking", content: "private", state: "complete", durationMs: 3_700 }],
    } as unknown as UIMessage;
    const html = renderToStaticMarkup(
      <StreamedChatMessage fragments={{}} message={message} workspaceId="fixture-workspace" />,
    );
    expect(html).toContain(`${tool ? "Worked" : "Thought"} for 4s`);
    expect(html).toContain('inert="" aria-hidden="true"');
  });

  it.each([undefined, -1, Number.NaN, Number.POSITIVE_INFINITY])("does not invent a duration from %s", (durationMs) => {
    const message = {
      id: "untimed", role: "assistant",
      parts: [{ type: "thinking", content: "Inspect lesson", durationMs }],
    } as unknown as UIMessage;
    const html = renderToStaticMarkup(
      <StreamedChatMessage fragments={{}} message={message} workspaceId="fixture" />,
    );
    expect(html).toContain("Thought");
    expect(html).not.toContain("Thought for");
  });

  it("does not sum overlapping tool durations into a chain timer", () => {
    const message = {
      id: "parallel-tools", role: "assistant",
      parts: ["read-1", "read-2"].map(id => ({
        type: "tool-call", id, name: "read_file", arguments: "{}", state: "complete", durationMs: 3_700,
      })),
    } as unknown as UIMessage;
    const html = renderToStaticMarkup(
      <StreamedChatMessage fragments={{}} message={message} workspaceId="fixture" />,
    );
    expect(html).toContain("Worked");
    expect(html.replace(/<style[^>]*>[\s\S]*?<\/style>/gu, "")).not.toContain("Worked for");
    expect(html.match(/3\.7s/gu)).toHaveLength(2);
  });

  it.each([true, false])("shows the native tool outcome from its structured error flag (%s)", error => {
    const message = { id: "native-result", role: "assistant", parts: [{ type: "tool-call", id: "native-call", name: "execute", state: "complete", input: {},
      output: { toolCallId: "native-call", status: "completed", content: [{ type: "content", content: { type: "text", text: "Permission.DeclinedError" } }], rawOutput: { metadata: { error } } },
    }] } as UIMessage;
    const html = renderToStaticMarkup(<StreamedChatMessage fragments={{}} message={message} workspaceId="fixture" />);
    expect(html).toContain(error ? "execute failed: Permission.DeclinedError" : "execute finished");
    expect(html.includes(">Failed<")).toBe(error);
  });

  it("renders dojo_ui_show as its authored fragment's preview instead of tool machinery", () => {
    const message = {
      id: "assistant-fragment",
      role: "assistant",
      parts: [{
        type: "tool-call",
        id: "show-1",
        name: "dojofoo_dojo_ui_show",
        state: "complete",
        input: { fragmentId: "regex-whitespace" },
        output: { fragmentId: "regex-whitespace" },
      }],
    } as UIMessage;

    const html = renderToStaticMarkup(
      <StreamedChatMessage
        fragments={{ "regex-whitespace": "Whitespace runs use the **one-or-more** quantifier." }}
        message={message}
        workspaceId="fixture-workspace"
      />,
    );

    expect(html).toContain('role="status">Preparing preview…');
    expect(html).not.toContain("dojo_ui_show");
    expect(html).not.toContain("Activity details");
  });
});

it.each([["complete", "finished"], ["error", "failed"]] as const)("keeps failed check details visible with tool state %s", (state, outcome) => {
  const message = { id: "checked", role: "assistant", parts: [{ type: "tool-call", id: "check", name: "dojo_lesson_verify", arguments: "{}", state, output: {
    passed: 1, failed: 1, total: 2, tests: [{ name: "keeps values", status: "passed", suite: [], failureMessages: [] }, { name: "handles empty input", status: "failed", suite: [], failureMessages: ["Expected [] but received undefined"] }],
  } }] } as UIMessage;
  const html = renderToStaticMarkup(<StreamedChatMessage message={message} fragments={{}} workspaceId="fixture" />);
  expect(html).toContain(`dojo_lesson_verify ${outcome}`);
  expect(html).toContain("1/2 lesson checks passed");
  expect(html).toContain("Expected [] but received undefined");
});

it("keeps a running Eve call visibly running until Eve finishes it", () => {
  const [message] = eveChatMessages([{ id: "partial", role: "assistant", parts: [{
    type: "tool", name: "read_file", label: "Read file", kind: "tool", callId: "read", stepIndex: 0, input: {}, state: "running", output: "Preview",
  }] }]);
  const html = renderToStaticMarkup(<StreamedChatMessage message={message!} fragments={{}} workspaceId="fixture" streaming />);
  expect(html).toContain("read_file running");
});

// The questions a tool call asks, as the message renders them: an open question is a form, an answered one is locked with its answer
describe("agent questions in the transcript", () => {
  const render = (part: ToolCallPart, streaming = false) => renderToStaticMarkup(
    <StreamedChatMessage fragments={{}} message={{ id: "asked", role: "assistant", parts: [part] }} streaming={streaming} onToolAnswer={async () => undefined} workspaceId="fixture" />,
  );
  const choice: ToolCallPart = { type: "tool-call", id: "choice", name: "elicitation", arguments: "{}",
    input: { question: "What next?", options: [{ id: "review", label: "Review" }] }, state: "input-complete" };

  it.each(["elicitation", "request_permission"])("renders a pending %s call as an open question", name => {
    const html = render({ ...choice, name }, true);
    expect(html).toContain("What next?");
    expect(html).toContain('role="radiogroup"');
    expect(html).not.toContain('aria-disabled="true"');
    expect(html).not.toContain(`${name} running`);
  });

  it("restores a native answer without reopening the completed question", () => {
    const html = render({ ...choice, state: "complete", output: { answers: { decision: ["review"] } },
      input: { questions: [{ id: "decision", title: "What next?", options: [{ id: "review", title: "Review" }] }] } });
    expect(html).toContain("What next?");
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain('aria-checked="true"');
  });

  it.each([false, true])("restores an authored question carried by a native tool result (ACP=%s)", wrapped => {
    const output = JSON.stringify({ dojoQuestion: {
      requestId: "question-42", title: "Which hint?", options: [{ id: "example", title: "An example" }, { id: "review", title: "Review" }], answers: { decision: ["example"] },
    } });
    const html = render({ ...choice, name: "execute", state: "complete", input: { code: "Native code-mode call" },
      output: wrapped ? { toolCallId: "call_native", status: "completed", content: [{ type: "content", content: { type: "text", text: output } }] } : output });
    expect(html).toContain("Which hint?");
    expect(html).toContain('aria-disabled="true"');
    expect(html.indexOf('aria-checked="true"')).toBeLessThan(html.indexOf("Review"));
    expect(html).not.toContain("execute finished");
  });

  it("does not mistake an ordinary tool for a question", () => {
    const html = render({ ...choice, name: "dojo_lesson_verify", state: "complete" });
    expect(html).not.toContain('role="radiogroup"');
    expect(html).toContain("dojo_lesson_verify finished");
  });

  it("offers Eve's free-form answer row when its question allows one", () => {
    const [message] = eveChatMessages([{ id: "assistant-1", role: "assistant", parts: [{
      type: "tool", name: "ask_question", label: "Ask a question", kind: "tool", callId: "native-call-1", stepIndex: 0,
      input: { question: "Raw arguments are not the UI request" }, state: "completed", output: { answer: "Review" },
      interaction: { interactionId: "request-42", turnId: "turn-1", stepIndex: 0, status: "settled", outcome: "accepted",
        request: { kind: "question", prompt: "Review this lesson?", display: "select", options: [{ id: "review", label: "Review" }], allowFreeform: true },
        answer: { interactionId: "request-42", optionId: "review" } },
    }] }]);
    const html = renderToStaticMarkup(<StreamedChatMessage fragments={{}} message={message!} onToolAnswer={async () => undefined} workspaceId="fixture" />);
    expect(html).toContain("Review this lesson?");
    expect(html).not.toContain("Raw arguments are not the UI request");
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain("Describe in your own words");
  });
});

describe("teaching evaluation results", () => {
  const evaluate = (part: Partial<ToolCallPart>, streaming = false) => renderToStaticMarkup(<StreamedChatMessage fragments={{}} streaming={streaming} workspaceId="fixture"
    message={{ id: "evaluation", role: "assistant", parts: [{ type: "tool-call", id: "evaluate", name: "dojofoo_dojo_authoring_evaluate", arguments: "{}", state: "complete", ...part } as ToolCallPart] }} />);

  it("shows a running evaluation as progress, not a stalled tool", () => {
    expect(evaluate({ state: "input-complete" }, true)).toContain("Evaluating teaching: trial and two judges, a few minutes");
  });

  it("summarizes verdicts instead of dumping JSON", () => {
    const html = evaluate({ output: JSON.stringify({ status: "material-failed", remaining: 1,
      decisions: { material: { blocking: [{ id: "solution-withholding" }], disputed: [{ id: "engagement" }] } } }) });
    expect(html).toContain("Lesson material needs a revision · 1 attempt left");
    expect(html).toContain("Revise: solution-withholding\nDisputed (one judge): engagement");
    expect(html).not.toContain("&quot;blocking&quot;");
  });

  it("explains preflight findings without spending an attempt", () => {
    const html = evaluate({ output: { status: "preflight-failed", error: "first:\n- Add the ## Teach section", next: "Fix these findings" } });
    expect(html).toContain("Preflight found gaps to fix (no attempt used)");
    expect(html).toContain("## Teach");
  });
});

describe("the lesson's own messages to the Sensei", () => {
  // The message's text, without its markup
  const sent = (content: string) => renderToStaticMarkup(<StreamedChatMessage fragments={{}} workspaceId="fixture"
    message={{ id: "learner", role: "user", parts: [{ type: "text", content }] }} />).replace(/<style[^>]*>[\s\S]*?<\/style>/gu, "").replace(/<[^>]+>/gu, "");

  it.each([
    "[dojo:begin-lesson]",
    "[dojo:check-observation]",
    "[dojo://lessons/001-normalize-handle/introduction]",
    "[dojo://lessons/001-normalize-handle/checks/latest]Use the completion tool now.",
    "[dojo://courses/starter-kata/lessons/002-validate-registration/context][dojo://lessons/002-validate-registration/introduction]",
  ])("hides %s from the learner transcript", content => {
    expect(sent(content)).toBe("");
  });

  it("keeps ordinary learner messages visible", () => {
    expect(sent("What should I try next?")).toContain("What should I try next?");
  });
});

describe("line references in the Sensei's words", () => {
  const said = (content: string) => renderToStaticMarkup(<StreamedChatMessage fragments={{}} workspaceId="fixture" onHighlight={() => {}}
    message={{ id: "reply", role: "assistant", parts: [{ type: "text", content }] }} />);

  it.each([
    ["[highlight:L3]", "Highlight line 3"],
    ["[highlight:L3-4]", "Highlight lines 3 to 4"],
    ["[highlight:L3-L4]", "Highlight lines 3 to 4"],
  ])("turns %s into a button that highlights the editor", (marker, name) => {
    expect(said(`Start at ${marker}, then compare.`)).toContain(`aria-label="${name}"`);
  });

  it.each(["highlight:L3", "[highlight:L0]", "[highlight:L4-2]"])("leaves %s as text", marker => {
    expect(said(`Start at ${marker}.`)).not.toContain('aria-label="Highlight line');
  });

  it("finds every reference embedded in prose", () => {
    const html = said("Start at [highlight:L2], then compare [highlight:L5-7].");
    expect(html).toContain('aria-label="Highlight line 2"');
    expect(html).toContain('aria-label="Highlight lines 5 to 7"');
  });
});
