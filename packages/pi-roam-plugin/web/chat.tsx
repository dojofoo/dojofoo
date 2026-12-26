import { type SessionId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { HomeApp } from "@earendil-works/pi-roam/v1/home";
import { AgentConversation, ConversationChoice } from "@earendil-works/pi-roam/v1/sessions";
import { createPortal, PiMark, homePath, navigate, useAction, useHeld, usePreHold } from "@earendil-works/pi-roam/v1/web";
import { useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { useMainConversation } from "@earendil-works/pi-roam/v1/web/sessions";
import { preHoldSessionComposer, AttachDrop, type SessionComposerHandle, Transcript, TranscriptDock, useMarkRead } from "@earendil-works/pi-roam/v1/web/transcript";
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CourseComposer } from "./composer.tsx";
import { Exercise, CurrentConversation } from "./tool-cards.tsx";
import { MarkdownEnginesProvider } from "@earendil-works/elanor-markdown/react";
import { type MentorProps, ComposerSpinner, useEditorScheme, highlightCode, codeColors, Button } from "../dist/uix.js";
import { tools } from "../dist/tools.ts";
import { Inventory, Library } from "../own.ts";

export type ActiveChat = { session: SessionId; authoring: boolean };
// Inspect the same verified chat, including the current kata's save callback.
export const ActiveMentor = createContext<{
  update(session?: ActiveChat): void;
  target: HTMLDivElement | null;
  mount(node: HTMLDivElement | null): void;
}>(null!);

export function InspectorSlot() {
  const { mount } = useContext(ActiveMentor);
  return <div ref={mount} className="contents" />;
}

// Keep the same indicator through session creation, tool verification and Roam's first render.
export function ChatShell({ children }: { children: ReactNode }) {
  return <div data-dojo-chat-shell="" className="relative flex min-h-0 min-w-0 flex-1 flex-col">
    <div role="status" aria-label="Loading chat" className="absolute inset-0 grid place-items-center text-(--muted)">
      <span className="motion-safe:animate-spin"><ComposerSpinner size={22} /></span>
    </div>
    {children}
  </div>;
}

export const pendingChat = <span hidden data-chat-pending="" />;

export function Mentor(props: MentorProps) {
  return <ChatShell><CourseChat key={JSON.stringify([props.run, props.lesson])} {...props} /></ChatShell>;
}

function CourseChat({ run, lesson, ...exercise }: MentorProps) {
  const { update } = useContext(ActiveMentor);
  const hold = useHeld(Library, {}, []);
  const access = hold.kind === "ready" ? hold.held.plain : undefined;
  const { overlap, error } = useAction(access);
  const [session, setSession] = useState<SessionId>();
  useEffect(() => {
    if (!access) return;
    let active = true;
    void overlap(ctx => access.mentor({ run, lesson }, ctx)).then(result => {
      if (active && result.kind === "done") setSession(result.value);
    });
    return () => { active = false; };
  }, [access, run, lesson, overlap]);
  const authoring = !!exercise.review;
  useEffect(() => {
    if (!session) return;
    update({ session, authoring });
    return () => update(undefined);
  }, [session, authoring, update]);
  if (hold.kind === "failed") return hold.error;
  if (hold.kind === "unavailable") return hold.why ?? "Course chat unavailable.";
  if (!session) return error ?? pendingChat;
  return <Exercise.Provider value={exercise}><Tutor session={session} authoring={authoring} /></Exercise.Provider>;
}

function Tutor({ session, authoring }: { session: SessionId; authoring: boolean }) {
  const { target } = useContext(ActiveMentor);
  const coding = !!useContext(Exercise).kata;
  const main = useMainConversation(session);
  const conversation = main.kind === "ready" ? main.main : undefined;
  const hold = useHeld(Inventory, { session }, []);
  const access = hold.kind === "ready" ? hold.held.can.configure : undefined;
  const { overlap, error } = useAction(access);
  const preHold = usePreHold();
  useEffect(() => {
    if (!conversation) return;
    // Roam's Coding rail warms both holds. Only mount the chat after course verification.
    preHold(AgentConversation, { session, conversation }, []);
    preHoldSessionComposer(preHold, session, conversation);
  }, [preHold, session, conversation]);
  const expected = (authoring ? [tools.draft, tools.propose] :
    [tools.ask, tools.surface, tools.context, ...(coding ? [tools.complete, tools.check] : [])])
    .map(tool => tool.name).sort().join(",");
  const [checked, setChecked] = useState<{ conversation: ConversationKey; expected: string; allowed: boolean }>();
  useEffect(() => {
    if (!access || !conversation) { setChecked(undefined); return; }
    let active = true;
    void overlap(ctx => access.teach({ conversation }, ctx)).then(result => {
      if (!active || result.kind !== "done") return;
      setChecked({ conversation, expected, allowed: result.value.sort().join(",") === expected });
    });
    return () => { active = false; };
  }, [access, conversation, overlap, expected]);
  function content() {
    if (hold.kind === "failed") return hold.error;
    if (main.kind === "failed") return main.error;
    if (main.kind === "unavailable" || hold.kind === "unavailable" || (hold.kind === "ready" && !access)) return "Course chat unavailable.";
    if (error) return error;
    if (!conversation || checked?.conversation !== conversation || checked.expected !== expected) return pendingChat;
    if (!checked.allowed) return "The chat tools could not be isolated.";
    return <Chat key={conversation} session={session} conversation={conversation} />;
  }
  return target ? createPortal(content(), target) : content();
}

export function Chat({ session, conversation }: { session: SessionId; conversation: ConversationKey }) {
  const composer = useRef<SessionComposerHandle>(null);
  const feed = useHeld(AgentConversation, { session, conversation }, []);
  const choice = useHeld(ConversationChoice, { session, conversation }, ["model"]);
  const model = choice.kind === "ready" ? choice.held.data.model : null;
  const models = useSessionModels(session, "own");
  const missing = models.kind === "ready" && !models.rows.some(row => row.models.length);
  const { aboveComposer, kata } = useContext(Exercise);
  const scheme = useEditorScheme();
  const highlighter = useMemo(() => {
    const highlight = async (code: string, language: string) =>
      (await highlightCode(code, language.toLowerCase(), scheme.theme.name)).tokens;
    return { highlight, draft: highlight, peek: () => undefined };
  }, [scheme.theme.name]);
  const { onShown } = useMarkRead(session);
  const loading = feed.kind === "loading" || choice.kind === "loading" || models.kind === "loading";
  return <div style={codeColors(scheme.theme)} data-roam-chat="" data-dojo-native="" data-chat-pending={loading || undefined} className="flex min-h-0 flex-1 flex-col
    [&_*]:[font-family:var(--font)]! [&_:is(time,[data-figure-value],code,pre,kbd,samp,code_*,pre_*,kbd_*,samp_*)]:font-mono! [&_:is(time,[data-figure-value])]:tabular-nums
    control:before:bg-transparent! control:h-7! control:px-2! control:py-0! control:gap-1.5! control:corner-squircle! control:rounded-[calc(8px*var(--squircle-factor,1))]!
    control:[font-family:var(--font)]! control:text-[length:var(--fs-caption)]! control:text-(--muted)! control:transition-colors! control:duration-(--motion-fast)! control:ease-(--ease-fast)!
    control:bg-transparent! control:hover:bg-(--hover)! control:aria-expanded:bg-(--hover)!
    [&_[data-composer-figures]_[data-figure]]:items-center!
    [--semantic-color-icon-primary:var(--ink)] [--semantic-color-icon-secondary:var(--muted)]
    [&_[data-transcript-activity]>:last-child_span]:font-mono! [&_[data-transcript-activity]>:last-child_span]:tabular-nums
    [&_:is([data-code-snippet],[data-transcript-user]>*)]:corner-squircle! [&_:is([data-code-snippet],[data-transcript-user]>*)]:rounded-(--box-radius)!
    [&_[data-transcript-edge=start]]:text-sm! [&_[data-transcript-edge=start]]:py-6! [&_[data-transcript-edge=start]]:font-normal! [&_[data-transcript-edge=start]]:text-(--muted)!
    [&_:is([data-notice],[data-composer-state])]:mx-auto! [&_:is([data-notice],[data-composer-state])]:max-w-sm!
    [&_:is([data-notice],[data-composer-state])]:rounded-(--box-radius)! [&_[data-notice=negative]]:p-4! [&_[data-notice=negative]]:text-center! [&_:is([data-notice],[data-composer-state])]:text-sm!
    [--semantic-color-background-fill-secondary:var(--surface-3)] [--semantic-color-background-fill-selected:var(--brand)] [--semantic-color-background-canvas:var(--page)] [--semantic-color-background-surface:var(--panel)] [--semantic-color-text-primary:var(--ink)] [--semantic-color-text-secondary:var(--muted)] [--semantic-color-border-secondary:var(--line)] [--semantic-font-family-ui:var(--font)]">
    <AttachDrop to={composer}>
      <CurrentConversation.Provider value={conversation}><MarkdownEnginesProvider engines={{ highlighter }}>
      <Transcript session={session} conversation={conversation} onShown={onShown}
        onPickModel={() => composer.current?.pickModel()} onQuote={quote => composer.current?.quote(quote)} />
      </MarkdownEnginesProvider></CurrentConversation.Provider>
      {missing && <div role="alert" className="m-auto flex w-full max-w-sm flex-col items-center gap-3 px-4 py-6 text-center">
        <PiMark size={32} />
        <h2 className="text-lg font-medium text-(--text)">Connect a model</h2>
        <p className="text-sm text-(--muted)">Sign in to a provider in Roam, or reconnect if you’ve already signed in.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={() => navigate(homePath([], HomeApp))}>Sign in</Button>
          <Button variant="secondary" onClick={() => window.location.reload()}>Reconnect</Button>
        </div>
      </div>}
      <TranscriptDock>
        {aboveComposer}
        <CourseComposer session={session} conversation={conversation} model={model} missing={missing}
          canSend={feed.kind === "ready" && !!feed.held.can.send} beforeSend={kata?.beforeSend} composer={composer} />
      </TranscriptDock>
    </AttachDrop>
  </div>;
}
