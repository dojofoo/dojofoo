import type { UIMessage } from "@tanstack/ai-client";
import { describe, expect, it } from "vitest";
import { earlierSessions, projectChatTimeline } from "./chat-timeline";

const message = (id: string): UIMessage => ({ id, role: "assistant", parts: [{ type: "text", content: id }] });

describe("chat timeline projection", () => {
  it("recovers only the linked Sensei history for this lesson and agent, oldest first", () => {
    const current = { id: "now", agent: "claude", persona: "sensei" as const, courseId: "course", lessonId: "a" };
    const previous = { ...current, id: "previous", replacedBy: current.id };
    const first = { ...current, id: "first", replacedBy: previous.id };
    expect(earlierSessions([current, previous, first, { ...previous, id: "other", agent: "codex" },
      { ...previous, id: "elsewhere", lessonId: "b" }, { ...first, id: "separate", courseId: "another" }], current))
      .toEqual([first, previous]);
    expect(earlierSessions([{ ...previous, unavailable: true }, first], current)).toEqual([first]);
    expect(earlierSessions([{ ...current, replacedBy: previous.id }, previous], current)).toEqual([previous]);
  });

  it("keeps a host event anchored before later agent output", () => {
    expect(projectChatTimeline(
      [message("before"), message("agent-response")],
      [{ afterMessageId: "before", message: message("check") }],
    ).map(({ id }) => id)).toEqual(["before", "check", "agent-response"]);
  });

  it("retains an event when its anchor is no longer in the recovered window", () => {
    expect(projectChatTimeline(
      [message("recovered")],
      [{ afterMessageId: "missing", message: message("check") }],
    ).map(({ id }) => id)).toEqual(["recovered", "check"]);
  });
});
