import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { agentIds, agentRow, offeredAgents } from "@dojofoo/protocol";
import type { Persona } from "@dojofoo/harness/api";
import { ConversationRows, historyRow } from "./conversation-history";

// The agents GET /agents lists: the offered ones, as the shipped record says, the first selected
const offered = offeredAgents().map(row => row.id);
const [selected, other] = offered as [string, string];
const agents = offered.map(id => ({ id, name: agentRow(id).name, selected: id === selected }));
const notOffered = agentIds.find(id => !offered.includes(id))!;
type Record = Parameters<typeof historyRow>[0];
const record = (overrides: Partial<Record> = {}): Record => ({ id: "s1", agent: selected, createdAt: "2026-11-04T00:00:00.000Z", firstMessage: "Outline the course", ...overrides });
const ended = { endedAt: "2026-11-05T00:00:00.000Z" };

/** The menu's list once `GET /sessions` answers with these records, as ConversationHistory renders it */
const menu = (records: Record[], persona: Persona, current?: string) =>
  renderToStaticMarkup(<ConversationRows rows={records.map(item => historyRow(item, persona, agents))} current={current} onPick={() => {}} />);
/** What a pick hands the page (ConversationHistory's onPick); a DOM-free test can't click the row */
const pick = (item: Record, persona: Persona) => {
  const row = historyRow(item, persona, agents);
  return row.action ? { id: row.id, agent: row.agent, readOnly: row.action.readOnly } : undefined;
};

describe("the history menu's rows (D31)", () => {
  it.each(["sensei", "kyoshi"] as const)("%s: a live conversation shows its first message, agent and model, and opens", persona => {
    const html = menu([record({ model: "fixture-model" })], persona);
    expect(html).toContain("Outline the course");
    expect(html).toContain(`${agentRow(selected as never).name} · fixture-model`);
    expect(html).toContain(" · live</span></button>");
    expect(pick(record(), persona)).toEqual({ id: "s1", agent: selected, readOnly: false });
  });

  it.each(["sensei", "kyoshi"] as const)("%s: a live conversation on another agent opens too; the page asks to switch first", persona => {
    const html = menu([record({ agent: other })], persona);
    expect(html).toContain(`${agentRow(other as never).name} · `);
    expect(html).toContain(" · live</span></button>");
    expect(pick(record({ agent: other }), persona)).toEqual({ id: "s1", agent: other, readOnly: false });
  });

  it.each(["sensei", "kyoshi"] as const)("%s: an unavailable conversation is no longer available and can't be opened", persona => {
    const html = menu([record({ ...ended, unavailable: true })], persona);
    expect(html).toContain(" · no longer available");
    expect(html).not.toContain("<button");
  });

  it.each(["sensei", "kyoshi"] as const)("%s: a conversation on an agent GET /agents doesn't list isn't available and can't be opened", persona => {
    const html = menu([record({ agent: notOffered })], persona);
    expect(html).toContain(`${agentRow(notOffered).name} isn&#x27;t available`);
    expect(html).not.toContain("<button");
  });

  it("Sensei can't open an ended or replaced conversation", () => {
    const html = menu([record({ ...ended }), record({ id: "s2", ...ended, replacedBy: "s3" })], "sensei");
    expect(html).toContain(" · ended");
    expect(html).toContain(" · replaced");
    expect(html).not.toContain("<button");
  });

  it("Kyoshi opens an ended or replaced conversation read-only, on another agent too", () => {
    const html = menu([record({ ...ended }), record({ id: "s2", ...ended, replacedBy: "s3" })], "kyoshi");
    expect(html.match(/<button/g)).toHaveLength(2);
    expect(pick(record({ ...ended }), "kyoshi")).toEqual({ id: "s1", agent: selected, readOnly: true });
    expect(pick(record({ ...ended, replacedBy: "s3" }), "kyoshi")).toMatchObject({ readOnly: true });
    expect(pick(record({ ...ended, agent: other }), "kyoshi")).toEqual({ id: "s1", agent: other, readOnly: true });
  });

  it("a conversation with no message yet says so, and the open one is marked current", () => {
    const html = menu([record({ firstMessage: undefined })], "kyoshi", "s1");
    expect(html).toContain("No messages yet");
    expect(html).toContain('aria-current="true"');
  });

  it("an empty list says there are no conversations yet", () => {
    expect(menu([], "sensei")).toContain("No conversations yet.");
  });
});
