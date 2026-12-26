import { uuidv7, type SessionId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import { useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { surfaceTree } from "../surface.ts";
import { AgentQuestion, CodeBlock, type MentorProps, Button } from "../dist/uix.js";

export const Exercise = createContext<Pick<MentorProps, "practice" | "aboveComposer" | "review" | "kata">>({});
export const CurrentConversation = createContext<ConversationKey | undefined>(undefined);

export function Proposal({ input }: { input: Record<string, unknown> }) {
  const { review } = useContext(Exercise);
  const [message, setMessage] = useState("");
  const { file, before, after } = input;
  if (!review || typeof file !== "string" || typeof before !== "string" || typeof after !== "string") return null;
  return <section className="grid min-w-0 gap-3">
    <strong className="break-all">{file}</strong>
    <CodeBlock code={"- " + before.replaceAll("\n", "\n- ") + "\n+ " + after.replaceAll("\n", "\n+ ")} lang="diff" />
    <Button size="sm" onClick={() => setMessage(review(file, before, after) || "Review the change in the editor before saving.")}>Review in editor</Button>
    {message && <p role="status">{message}</p>}
  </section>;
}

export function ProgressButton() {
  const { practice } = useContext(Exercise);
  return practice ? <Button size="sm" onClick={practice.open}>{practice.title}</Button> : null;
}

export function CheckResult({ output }: { output: string }) {
  const checked = useContext(Exercise).kata?.checked;
  useEffect(() => { checked?.(); }, [checked, output]);
  try {
    const report = JSON.parse(output);
    return <p>{report.passed} of {report.total} checks passed</p>;
  } catch { return null; }
}

export function Completion({ session }: { session: SessionId }) {
  const { kata } = useContext(Exercise);
  if (!kata?.passed) return null;
  return <Question session={session} title="What would you like to do next?" completion
    options={kata.next ? ["Review", "Move on", "Pause"] : ["Review", "Pause"]} />;
}

export function Question({ session, title, options, completion }: { session: SessionId; title: string; options: unknown; completion?: boolean }) {
  const { kata } = useContext(Exercise);
  const conversation = useContext(CurrentConversation);
  const hold = useHeld(AgentConversation, conversation ? { session, conversation } : undefined, []);
  const sender = hold.kind === "ready" ? hold.held.can.send : undefined;
  const { overlap } = useAction(sender);
  const choices = Array.isArray(options) ? options.map((value, i) => ({ id: String(i), title: String(value) })) : [];
  if (!conversation) return <p>{title}</p>;
  return <AgentQuestion shortcutsRequireFocus disabled={!sender}
    questions={[{ id: "answer", title, options: choices, allowOther: !completion, skippable: false, freeText: !choices.length, nextLabel: "Send" }]}
    onAnswer={async ({ answer }) => {
      const text = answer?.otherText?.trim() || choices[Number(answer?.selectedIds[0])]?.title;
      if (!sender || !text) throw new Error("Choose an answer first.");
      if (completion && text === "Move on") return kata?.next?.();
      if (kata?.beforeSend && !await kata.beforeSend()) throw new Error("Save the kata before replying.");
      const result = await overlap(ctx => sender.submit({ parts: [text], whenBusy: "followUp", requestId: uuidv7() }, ctx));
      if (result.kind !== "done") throw new Error("Could not send this answer.");
    }} />;
}

export function LearningCard({ input }: { input: unknown }) {
  const tree = surfaceTree(input);
  if (!tree) return null;
  function show(key: string): ReactNode {
    const node = tree!.get(key)!;
    switch (node.component) {
      case "Card": return <section key={key} className="rounded-(--box-radius) bg-(--surface-3) p-4 shadow-(--shadow-3) corner-squircle">{show(node.child)}</section>;
      case "Column": return <div key={key} className="grid gap-3">{node.children.map(show)}</div>;
      case "Row": return <div key={key} className="flex flex-wrap gap-3">{node.children.map(show)}</div>;
      case "Divider": return <hr key={key} className="border-(--fluid-hairline)" />;
      case "Text": return <p key={key} className={node.variant === "caption" ? "text-xs text-(--muted)" : "text-sm"}>{node.text}</p>;
    }
  }
  return <div className="wrap-anywhere whitespace-pre-wrap text-(--ink)">{show("root")}</div>;
}
