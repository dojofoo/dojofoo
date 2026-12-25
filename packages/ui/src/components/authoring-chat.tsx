import { useState, type ReactNode } from "react";
import type { UIMessage } from "@tanstack/ai-react";
import type { AskUserAnswer } from "@dojofoo/ui/ask-user-questions";
import { ChatContainer, ChatContainerContent, ChatContainerFooter } from "@dojofoo/ui/chat-container";
import { Composer, workspaceComposerOptions, type ComposerAgent, type ComposerModel } from "@dojofoo/uix/containers/assistant-home";
import { AiBrain01Icon } from "@dojofoo/uix/icons";
import { ConversationContent } from "@dojofoo/uix/containers/learning-workspace";
import { Button } from "@dojofoo/uix/components/button";
import { Icon } from "@dojofoo/uix/components/app-shell";
import { StreamedChatMessage } from "@/components/chat/streamed-message";
import { ChatTranscript } from "./chat/assistant-response";
import { useChatScroll } from "@/hooks/use-chat-scroll";
import type { ChatAction } from "@/lib/chat-failure";
import type { CodeHighlight } from "@/lib/code-highlight";

/** A failure with its actions (D33); "try-again" keeps the "Reload conversation" button the specs click */
export type ChatFailureView = { message: string; actions: ChatAction[]; refusedAgent?: string; login?: string; agentName?: string; retryAfter?: string };

/** An agent conversation's presentation */
export function AuthoringChat({ messages, earlier, retryEarlier, status, busy, inputDisabled = false, readOnly = false, value, onValueChange, onSend, onStop, onAnswer, error, onRetryLoad, embedded = false, attachments = false, files, onFilesChange, placeholder = "Shape this lesson with Kyoshi…", agent, agents, onAgentChange, agentChanging, model, models, modelChanging, onModelChange, effort, onEffortChange, onSignIn, signInNeeded, onReconnect, checking, checkError, fragments, onHighlight, notice }: {
  earlier?: UIMessage[];
  retryEarlier?(): void;
  embedded?: boolean;
  /** A status line or notice above the composer */
  notice?: ReactNode;
  agent?: ComposerAgent;
  agents?: ComposerAgent[];
  onAgentChange?(id: string): void;
  agentChanging?: boolean;
  /** The conversation's model menu (Sensei); without models the menu stays empty */
  model?: string;
  models?: ComposerModel[];
  modelChanging?: boolean;
  onModelChange?(value: string): void;
  /** The chosen model's effort, from its `efforts` */
  effort?: string;
  onEffortChange?(value: string | undefined): void;
  /** Opens the coding agent's sign-in, where dojo can sign it in: for a provider whose login lapsed, or for the agent */
  onSignIn?(provider?: string): void;
  onReconnect?(): void;
  checking?: boolean;
  checkError?: string;
  /** Signed in to none of its providers */
  signInNeeded?: boolean;
  placeholder?: string;
  messages: UIMessage[];
  status: string;
  busy: boolean;
  inputDisabled?: boolean;
  readOnly?: boolean;
  value: string;
  onValueChange(value: string): void;
  onSend(value: string, files: File[]): void | Promise<void>;
  attachments?: boolean;
  files?: File[];
  onFilesChange?: (files: File[]) => void;
  onStop?: () => void;
  onAnswer(answers: Record<string, AskUserAnswer>): void | Promise<void>;
  error?: string | ChatFailureView;
  onRetryLoad?: () => void;
  /** A kata lesson's authored fragments (Sensei's dojo_ui_show) */
  fragments?: Record<string, string>;
  onHighlight?: (highlight: CodeHighlight) => void;
}) {
  const { viewportRef, scrollToBottom } = useChatScroll();
  const [command, setCommand] = useState("");
  const active = busy || status === "submitted" || status === "streaming";
  const login = !active && !readOnly && typeof error === "object" && error.actions.includes("login") && onReconnect && onSignIn;
  const recovery = login && <div role="alert" className="m-auto flex w-full max-w-sm flex-col items-center gap-3 px-4 py-6 text-center">
    <Icon icon={agent?.icon ?? AiBrain01Icon} size={32} />
    <h2 className="text-lg font-medium text-(--text)">Reconnect {agent?.name}</h2>
    <p className="text-sm text-(--muted)">Your last request didn’t finish. Sign in again or reconnect if you’ve already signed in.</p>
    <div className="flex flex-wrap justify-center gap-2">
      <Button disabled={checking} onClick={() => login()}>Sign in to {agent?.name}</Button>
      <Button disabled={checking} variant="secondary" onClick={onReconnect}>{checking ? "Checking…" : "Reconnect"}</Button>
    </div>
    {checkError && <p className="text-sm text-destructive">{checkError}</p>}
    <details className="text-xs text-(--muted)"><summary className="cursor-pointer">Error details</summary>
      <p className="mt-2 wrap-anywhere">{typeof error === "object" && error.message}</p>
    </details>
  </div>;
  const transcript = <div data-testid="authoring-chat-pane" className="contents">
      {retryEarlier && <Button variant="secondary" size="sm" onClick={retryEarlier}>Retry loading earlier messages</Button>}
      {earlier?.length ? <>
        <ChatTranscript messages={earlier} streaming={false}
          renderMessage={message => <StreamedChatMessage fragments={fragments ?? {}} message={message} workspaceId="" />} />
        <div role="separator" className="flex items-center gap-3 text-xs text-(--muted) before:h-px before:flex-1 before:bg-current/20 after:h-px after:flex-1 after:bg-current/20">Earlier messages restored</div>
      </> : null}
      <ChatTranscript messages={messages} streaming={status === "submitted" || status === "streaming"}
        renderMessage={(message, streaming) => <StreamedChatMessage fragments={fragments ?? {}} message={message} onHighlight={onHighlight} onToolAnswer={readOnly || login ? undefined : answers => { scrollToBottom(); return onAnswer(answers); }} streaming={streaming} workspaceId="" />} />
      {recovery || (typeof error === "string" ? <>
        <p role="alert" className="text-sm text-destructive">{error}</p>
        {!active && onRetryLoad ? <Button onClick={onRetryLoad}>Reload conversation</Button> : null}
      </> : error ? <FailureActions failure={error} active={active} agents={agents} onAgentChange={onAgentChange} onRetryLoad={onRetryLoad} onSignIn={onSignIn} /> : null)}
    </div>;
  const composer = <>{!login && notice}<div data-testid={login ? "sign-in-composer" : "authoring-chat-composer"}>
      <Composer key={login ? "login" : "message"} {...workspaceComposerOptions}
        attachments={login ? false : attachments || "unavailable"} files={login ? [] : files} onFilesChange={login ? undefined : onFilesChange}
        models={models ?? []} model={model} modelChanging={modelChanging} onModelChange={onModelChange} effort={effort} onEffortChange={onEffortChange}
        onSignIn={onSignIn} signInNeeded={!login && signInNeeded} agent={agent ?? { name: "Coding agent", icon: AiBrain01Icon }}
        agents={agents} onAgentChange={onAgentChange} agentChanging={agentChanging}
        label={login ? "Sign-in command" : undefined} submitDisabled={Boolean(login && (command.trim() !== "/login" || checking || modelChanging || agentChanging))}
        // A message sent while the agent works joins its turn, so the composer stays open
        disabled={inputDisabled || readOnly} busy={active} onStop={onStop}
        history={login ? [] : messages.filter(({ role }) => role === "user").map(entry => entry.parts.flatMap(part => part.type === "text" ? [part.content] : []).join(""))}
        onSend={(text, selected) => {
          if (text.trim() === "/login") {
            if (!onSignIn) throw new Error("Sign-in is unavailable here. Check your agent’s login in a terminal.");
            if (selected.length) throw new Error("Remove attachments before signing in.");
            return onSignIn();
          }
          if (login) return;
          scrollToBottom();
          return onSend(text, selected);
        }} onValueChange={login ? setCommand : onValueChange} placeholder={login ? "Type /login to sign in" : placeholder} value={login ? command : value} />
    </div></>;
  if (embedded) return <ConversationContent scroller={viewportRef} composer={composer}>{transcript}</ConversationContent>;
  return <ChatContainer><ChatContainerContent viewportRef={viewportRef}>{transcript}</ChatContainerContent>
    <ChatContainerFooter>{composer}</ChatContainerFooter></ChatContainer>;
}

/** The failure's message, then its actions: try again, another agent, the agent's login, a page reload or the dashboard */
function FailureActions({ failure, active, agents, onAgentChange, onRetryLoad, onSignIn }: {
  failure: ChatFailureView; active: boolean; agents?: ComposerAgent[]; onAgentChange?(id: string): void; onRetryLoad?: () => void; onSignIn?(): void;
}) {
  const others = (agents ?? []).filter(choice => choice.value !== failure.refusedAgent);
  return <>
    <p role="alert" className="text-sm text-destructive">{failure.message}{failure.retryAfter ? ` Try again in ${failure.retryAfter}.` : ""}</p>
    {failure.actions.includes("login") && failure.login && !onSignIn ? <p className="text-sm">Log in to {failure.agentName ?? "your coding agent"}: run <code>{failure.login}</code> in a terminal.</p> : null}
    <div className="flex flex-wrap gap-2">
      {failure.actions.includes("login") && onSignIn ? <Button onClick={() => onSignIn()}>Sign in to {failure.agentName ?? "your coding agent"}</Button> : null}
      {failure.actions.includes("choose-agent") && onAgentChange ? others.map(choice => choice.value
        ? <Button key={choice.value} variant="secondary" onClick={() => onAgentChange(choice.value!)}>Choose {choice.name}</Button> : null) : null}
      {failure.actions.includes("try-again") && !active && onRetryLoad ? <Button onClick={onRetryLoad}>Reload conversation</Button> : null}
      {failure.actions.includes("reload-page") ? <Button onClick={() => window.location.reload()}>Reload the page</Button> : null}
      {failure.actions.includes("dashboard") ? <Button onClick={() => window.location.assign("/")}>Back to the dashboard</Button> : null}
    </div>
  </>;
}
