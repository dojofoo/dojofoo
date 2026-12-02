import { describe, expect, it } from "vitest";
import { resolveACPHostTool } from "../src/local-acp.js";

describe("ACP host tool resolution", () => {
  it("resolves Antigravity's server-prefixed name and removes its display summary", () => {
    expect(resolveACPHostTool({ serverName: "ai-sdk-harness-tools", toolNames: ["ask_question"], toolCall: {
      toolCallId: "call-1", title: "Run tool", name: "mcp_ai-sdk-harness-tools_ask_question",
      rawInput: { toolSummary: "Ask the learner", question: "Why?" },
    } })).toEqual({ toolName: "ask_question", input: { question: "Why?" } });
  });

  it("does not authorize a similarly named tool from another MCP server", () => {
    expect(resolveACPHostTool({ serverName: "ai-sdk-harness-tools", toolNames: ["ask_question"], toolCall: {
      toolCallId: "call-1", title: "Run tool", name: "mcp__other__ask_question", rawInput: {},
    } })).toBeUndefined();
  });
});
