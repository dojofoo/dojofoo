import { useEveAgent } from "@dojofoo/harness/react";
import { activeTurn, eveChatMessages, openInteractions } from "@dojofoo/harness/messages";
import { conversationOf } from "@dojofoo/harness/client";
import { useQuery } from "@tanstack/react-query";
import { conversationQuery, earlierMessagesQuery, type PreloadedConversation } from "@/lib/learn-queries";
import type { SendTurnOptions } from "@dojofoo/harness/client";
import type { Persona } from "@dojofoo/harness/api";
import { agentRow, isAgentId } from "@dojofoo/protocol";
import type { AskUserAnswer } from "@dojofoo/ui/ask-user-questions";
import { useEffect, useMemo, useReducer, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import { projectChatTimeline, type AnchoredChatEvent } from "@/lib/chat-timeline";
import type { CodeHighlight } from "@/lib/code-highlight";
import { AuthoringChat, type ChatFailureView } from "./authoring-chat";
import { chatApiError, chatFailure, classifyTurnFailure, type ChatFailure } from "@/lib/chat-failure";
import { chatMessageContent } from "@/lib/chat-files";
import { codingAgents } from "@/lib/coding-agents";
import { Button as UIXButton } from "@dojofoo/uix/components/button";
import { launchFetch } from "@/lib/launch-token";
import { AiBrain01Icon, AiMagicIcon } from "@dojofoo/uix/icons";
import type { ComposerAgent, ComposerModel } from "@dojofoo/uix/containers/assistant-home";
import { useViewTransitionSettled } from "@dojofoo/uix/lib/view-transition";
import { AgentSignIn } from "@dojofoo/uix/components/agent-sign-in";
import { useAgentSignIn } from "./use-agent-sign-in";

type Session = { id: string; agent: string; model?: string; effort?: string; courseId?: string; lessonId?: string };
/** An open conversation; a read-only one (an ended Kyoshi pick, D32) takes no input */
type Opened = Session & { readOnly?: boolean };
type Agent = { id: string; selected: boolean };
/** What the page shows, as Eve's `clientContext` takes it */
type PageContext = Exclude<NonNullable<SendTurnOptions["clientContext"]>, string | readonly string[]>;
type Page<T> = { data: T[]; pagination: { hasMore: boolean } };
/** A Sensei page's key: the course, and the kata lesson from step 5 */
type ChatPage = { course: string; lesson?: string };
const agentApi = (workspaceId: string, path = "") => `/api/v1/workspaces/${encodeURIComponent(workspaceId)}${path}`;


async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) throw await chatApiError(response);
  return response.json() as Promise<T>;
}

/** POST /sessions/default (D29): the page's default conversation, its replacement with `new` and `from`, or with `fresh` a new one that
 *  replaces nothing ("Continue in a new conversation", decision 21). A draft's page (Kyoshi) names no course. */
async function openDefault(workspaceId: string, page: ChatPage | undefined, options: { session?: string; from?: string; fresh?: boolean; signal?: AbortSignal } = {}) {
  const response = await launchFetch(agentApi(workspaceId, "/sessions/default"), {
    method: "POST", signal: options.signal, headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...(page ? { course: page.course, ...(page.lesson ? { lesson: page.lesson } : {}) } : {}),
      ...(options.from ? { new: true, from: options.from } : options.fresh ? { new: true } : options.session ? { session: options.session } : {}) }),
  });
  if (!response.ok) throw await chatApiError(response);
  return response.json() as Promise<{ session: Session; rewrite: boolean; notice?: "picked-unavailable" }>;
}

/** The failure as the conversation shows it, with the agent's name and login command for its actions */
function failureView(failure: ChatFailure | undefined, agent?: string): ChatFailureView | undefined {
  if (failure?.kind === "switching") return { message: failure.message, actions: ["try-again"] };
  if (failure?.kind !== "alert") return undefined;
  const row = agent && isAgentId(agent) ? agentRow(agent) : undefined;
  return { ...failure, ...(row ? { agentName: row.name, ...(row.login ? { login: row.login } : {}) } : {}) };
}

/** The status line when a requested conversation can't continue (no alert: the default conversation is open) */
const cantContinue = (agent: string) => `That conversation can't be continued, so the newest one on ${isAgentId(agent) ? agentRow(agent).name : agent} opened instead.`;

/** The chat's conversation: loading, failed to load, or open. Each open mounts the conversation afresh (`opening`), even when the default
 *  is the conversation that just failed; `picked` is a requested conversation the server honoured, while the page still asks for it */
type Load = { status: "loading" } | { status: "failed"; error: unknown } | { status: "open"; session: Opened; opening: number; picked: boolean };
type LoadEvent = { type: "load" } | { type: "failed"; error: unknown } | { type: "opened"; session: Opened; picked: boolean };

function load(state: Load, event: LoadEvent): Load {
  if (event.type === "load") return { status: "loading" };
  if (event.type === "failed") return { status: "failed", error: event.error };
  return { status: "open", session: event.session, picked: event.picked, opening: state.status === "open" ? state.opening + 1 : 0 };
}

/** Every persona uses the same conversation, uploads and session lifecycle, and gets its conversation from POST /sessions/default:
 *  a Sensei page passes `page`, a draft's page (Kyoshi) none. */
export function AgentChat({ workspaceId, persona, sessionId, readOnly = false, onSessionDropped, onOpened, onContinued, onSwitchRequest, embedded, clientContext, agents, onAgentChange, agentChanging, page, controls, hostEvents, fragments, onHighlight, aboveComposer }: {
  aboveComposer?: ReactNode;
  embedded?: boolean;
  /** The workspace's agent menu (useWorkspaceAgent) */
  agents?: ComposerAgent[];
  onAgentChange?(id: string): void;
  agentChanging?: boolean;
  workspaceId: string;
  persona: Persona;
  /** The conversation to open, from `?session=` or a history pick; the page never writes the default conversation's id. `readOnly`
   *  mounts it without the default lookup (an ended Kyoshi pick) */
  sessionId?: string;
  readOnly?: boolean;
  /** The server did not honour `sessionId`, or a requested conversation failed on open: the page drops `?session=` (replace: true) */
  onSessionDropped?(): void;
  /** The conversation that is open now, for the history menu's mark */
  onOpened?(session: { id: string; agent: string; readOnly: boolean }): void;
  /** "Continue in a new conversation" opened `id`: the page leaves read-only */
  onContinued?(id: string): void;
  /** A picked conversation's agent stopped being selected (409 agent_unavailable): the page asks to switch back (D33) */
  onSwitchRequest?(agentId: string): void;
  /** What the page shows, for every turn: the agent sees it, the conversation doesn't keep it */
  clientContext?: PageContext;
  page?: ChatPage;
  /** Lets the page send a message through the chat (Ask Sensei) */
  controls?: MutableRefObject<{ send(text: string): void } | null>;
  /** Cards the page owns (a kata lesson's check results), placed after the message that was last when each first appeared */
  hostEvents?: AnchoredChatEvent[];
  /** The lesson's authored fragments, for Sensei's dojo_ui_show */
  fragments?: Record<string, string>;
  onHighlight?(highlight: CodeHighlight): void;
}) {
  const current = useRef(sessionId);
  const [loaded, send] = useReducer(load, { status: "loading" });
  const session = loaded.status === "open" ? loaded.session : null;
  const error = loaded.status === "failed" ? loaded.error : undefined;
  const [selectedAgent, setSelectedAgent] = useState<string>();
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [value, setValue] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [notice, setNotice] = useState<string>();
  const placeholder = persona === "kyoshi" ? "Shape this lesson with Kyoshi…" : "Ask your Sensei…";
  const context: PageContext = { ...clientContext, workspaceId };
  const pageKey = page ? `${page.course}\0${page.lesson ?? ""}` : "";
  /** What the page asked for last; a different request starts with an empty composer */
  const loadKey = `${workspaceId}\0${persona}\0${pageKey}\0${sessionId ?? ""}\0${readOnly}`;
  const requested = useRef({ key: loadKey, session: sessionId });
  // A Sensei page's newest conversation, as its route preloaded it: shown while the page opens its default conversation, and
  // the start of that conversation when it is the same one
  const preloaded = useQuery({ ...conversationQuery(workspaceId, page ?? { course: "" }), enabled: persona === "sensei" && page !== undefined && !readOnly }).data ?? undefined;
  const recalled = preloaded && (sessionId === undefined || sessionId === preloaded.session.id) ? preloaded : undefined;
  const recalledMessages = useMemo(() => recalled ? eveChatMessages(conversationOf(recalled.events).messages) : [], [recalled]);
  /** The conversation that opened when the page's requested one was dropped */
  const dropped = useRef<string | undefined>(undefined);
  const open = (selected: Opened, picked = false) => {
    // Bookmark acceptance before reading history so retries reuse this session.
    current.current = selected.id;
    send({ type: "opened", session: selected, picked });
    onOpened?.({ id: selected.id, agent: selected.agent, readOnly: Boolean(selected.readOnly) });
  };
  /** The requested conversation was not honoured or can't continue: `selected` is open instead, and the page drops `?session=` */
  const drop = (selected: Session, notify: boolean) => {
    dropped.current = selected.id;
    if (notify) setNotice(cantContinue(selected.agent));
    onSessionDropped?.();
  };
  useEffect(() => {
    const previous = requested.current;
    requested.current = { key: loadKey, session: sessionId };
    // The page dropped the session it asked for and the conversation that opened instead is open: nothing loads again (decision 16)
    if (session && sessionId === undefined && previous.session !== undefined && dropped.current === session.id) return;
    if (session && current.current === sessionId && Boolean(session.readOnly) === readOnly) return;
    if (previous.key !== loadKey) { setValue(""); setFiles([]); setNotice(undefined); }
    current.current = sessionId;
    send({ type: "load" });
    const controller = new AbortController();
    // React's mount replay must settle before creating a durable conversation.
    queueMicrotask(() => {
      if (controller.signal.aborted) return;
      void (async () => {
        // A session runs on the coding agent it started with; the agent names a failure, so it is read alongside the open
        const agents = json<Page<Agent>>(agentApi(workspaceId, "/agents"), { signal: controller.signal });
        agents.then(page => { if (!controller.signal.aborted) setSelectedAgent(page.data.find(item => item.selected)?.id ?? ""); }, () => {});
        // A read-only pick is read as it is: an ended stream stays readable (D32)
        if (readOnly && sessionId) {
          await agents;
          const saved = await json<Session>(agentApi(workspaceId, `/sessions/${encodeURIComponent(sessionId)}`), { signal: controller.signal });
          if (controller.signal.aborted) return;
          open({ ...saved, readOnly: true });
          return;
        }
        const opened = await openDefault(workspaceId, page, { session: sessionId, signal: controller.signal });
        if (controller.signal.aborted) return;
        open(opened.session, sessionId !== undefined && !opened.rewrite);
        if (sessionId !== undefined && opened.rewrite) drop(opened.session, opened.notice === "picked-unavailable");
      })().catch(cause => { if (!controller.signal.aborted) send({ type: "failed", error: cause }); });
    });
    return () => controller.abort();
  }, [sessionId, readOnly, workspaceId, persona, pageKey, loadAttempt]);
  const status = notice || aboveComposer ? <>
    {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
    {aboveComposer}
  </> : undefined;
  const loadFailure = error === undefined ? undefined : chatFailure(error, { operation: "load", agentName: selectedAgent });
  // A switch in progress (409 agent_switching): load again once a second; after 30 seconds the failure offers Try again
  const switchingSince = useRef<number | undefined>(undefined);
  const switching = loadFailure?.kind === "switching";
  if (!switching) switchingSince.current = undefined;
  else switchingSince.current ??= Date.now();
  const switchingRetry = switching && Date.now() - switchingSince.current! < 30_000;
  useEffect(() => {
    if (!switchingRetry) return;
    const timer = setTimeout(() => setLoadAttempt(attempt => attempt + 1), 1_000);
    return () => clearTimeout(timer);
  }, [switchingRetry, error]);
  const recalledAgent = recalled && codingAgents.find(choice => choice.value === recalled.session.agent);
  // Eve's replay renders the whole conversation again; it starts once the page's view transition has finished
  const settled = useViewTransitionSettled();
  if (loaded.status !== "open" || !settled) return <AuthoringChat embedded={embedded} placeholder={placeholder} messages={recalledMessages} status="ready" busy={error === undefined} inputDisabled
    agent={recalledAgent}
    value={value} onValueChange={setValue} files={files} onFilesChange={setFiles} onSend={() => {}} onAnswer={() => {}}
    // A load that can only start over shows "Try again"
    error={loadFailure && (switchingRetry && loadFailure.kind === "switching" ? { message: loadFailure.message, actions: [] } : failureView(loadFailure, selectedAgent)
      ?? { message: error instanceof Error ? error.message : String(error), actions: ["try-again"] })}
    agents={agents} onAgentChange={onAgentChange} agentChanging={agentChanging} notice={status}
    onRetryLoad={error !== undefined ? () => setLoadAttempt(attempt => attempt + 1) : undefined} />;
  return <AgentConversation key={`${loaded.session.id}:${loaded.opening}`} embedded={embedded} workspaceId={workspaceId} session={loaded.session} placeholder={placeholder}
    hostEvents={hostEvents} fragments={fragments} onHighlight={onHighlight} notice={status}
    preloaded={recalled?.session.id === loaded.session.id ? recalled : undefined}
    clientContext={context} agents={agents} onAgentChange={onAgentChange} agentChanging={agentChanging} sensei={persona === "sensei"} controls={controls}
    value={value} onValueChange={setValue} files={files} onFilesChange={setFiles}
    picked={loaded.picked} onSwitchRequest={onSwitchRequest}
    onContinue={() => {
      void openDefault(workspaceId, page, { fresh: true }).then(opened => {
        // The page leaves read-only for the conversation open now: nothing loads again
        dropped.current = opened.session.id;
        open(opened.session);
        onContinued?.(opened.session.id);
      }).catch(cause => send({ type: "failed", error: cause }));
    }}
    onLeaveReadOnly={() => onSessionDropped?.()}
    onReload={() => { send({ type: "load" }); setLoadAttempt(attempt => attempt + 1); }}
    onEnded={() => {
      // A requested conversation that can't continue: the page's newest usable one opens, not a replacement of it (decision 18)
      const requestedOne = loaded.picked;
      void openDefault(workspaceId, page, requestedOne ? {} : { from: loaded.session.id }).then(opened => {
        open(opened.session);
        if (requestedOne) drop(opened.session, true);
      }).catch(cause => send({ type: "failed", error: cause }));
    }} />;
}

/** The session is Eve's: its own client resumes it, streams it, and takes messages and answers. */
function AgentConversation({ workspaceId, session, onReload, onEnded, embedded, value, onValueChange, files, onFilesChange, placeholder, clientContext, agents, onAgentChange, agentChanging, sensei, controls, hostEvents, fragments, onHighlight, notice, picked, onSwitchRequest, onContinue, onLeaveReadOnly, preloaded }: {
  embedded?: boolean; workspaceId: string; session: Opened;
  /** The conversation's stream up to a line, as the route preloaded it: Eve starts from these events and follows from there */
  preloaded?: PreloadedConversation;
  /** The page asked for this conversation and the server honoured it (a history pick) */
  picked: boolean;
  onSwitchRequest?(agentId: string): void;
  /** Read-only: "Continue in a new conversation" */
  onContinue(): void;
  /** Read-only, once its stream is gone (410): "Open the current conversation" */
  onLeaveReadOnly(): void;
  /** A status line above the composer */
  notice?: ReactNode;
  /** Read the conversation again: the page asks for its default conversation */
  onReload(): void;
  agents?: ComposerAgent[]; onAgentChange?(id: string): void; agentChanging?: boolean;
  /** Eve can't continue this session: an older Eve built it, it ended, or its coding agent isn't selected */
  onEnded(): void;
  value: string; onValueChange(value: string): void; files: File[]; onFilesChange(files: File[]): void;
  placeholder: string;
  clientContext: PageContext;
  /** Sensei's page: the model menu */
  sensei: boolean;
  controls?: MutableRefObject<{ send(text: string): void } | null>;
  hostEvents?: AnchoredChatEvent[];
  fragments?: Record<string, string>;
  onHighlight?(highlight: CodeHighlight): void;
}) {
  const context = useRef(clientContext);
  context.current = clientContext;
  const agent = useEveAgent({
    baseUrl: agentApi(workspaceId, `/sessions/${encodeURIComponent(session.id)}`),
    initialSession: { sessionId: session.id, streamIndex: preloaded?.streamIndex ?? 0 },
    ...(preloaded ? { initialEvents: preloaded.events } : {}),
    resume: true,
    prepareSend: input => ({ ...input, clientContext: context.current }),
  });
  const [failure, setFailure] = useState<{ error: unknown; operation: "send" | "cancel" | "answer"; file?: string }>();
  const [model, setModel] = useState(session.model);
  const [effort, setEffort] = useState(session.effort);
  const [models, setModels] = useState<ComposerModel[]>([]);
  const [modelChanging, setModelChanging] = useState(false);
  const [modelsRead, setModelsRead] = useState(0);
  // Eve replays the last failed turn on every attach. Acknowledge only that turn, never a later rejection.
  const loginKey = `dojo:reconnected:${workspaceId}:${session.id}`;
  const turn = agent.events.findLast(event => event.type === "turn.settled")?.data.turnId;
  const [reconnected, setReconnected] = useState(() => {
    try { return localStorage.getItem(loginKey); } catch { return null; }
  });
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string>();
  const acknowledgeLoginFailure = () => {
    if (turn && agent.error && classifyTurnFailure({ code: agent.error.name, message: agent.error.message }) === "sign-in") {
      setReconnected(turn);
      try { localStorage.setItem(loginKey, turn); } catch { /* Storage is optional. */ }
    }
    setCheckError(undefined);
    setFailure(undefined);
  };
  const signedIn = () => {
    acknowledgeLoginFailure();
    setModelsRead(value => value + 1);
  };
  const signIn = useAgentSignIn(workspaceId, session.agent, signedIn);
  const reconnect = async () => {
    setChecking(true);
    try {
      if (await signIn.check()) signedIn();
      else setCheckError("Still signed out. Finish signing in and try again.");
    } catch { setCheckError("Could not check the sign-in. Try again."); }
    finally { setChecking(false); }
  };
  const transcript = useMemo(() => eveChatMessages(agent.messages), [agent.messages]);
  const earlier = useQuery(earlierMessagesQuery(workspaceId, session));
  // A host card stays where it first appeared, after the message that was last then
  const anchors = useRef(new Map<string, string | null>());
  for (const event of hostEvents ?? []) {
    if (!anchors.current.has(event.message.id)) anchors.current.set(event.message.id, event.afterMessageId ?? transcript.at(-1)?.id ?? null);
  }
  const messages = useMemo(() => hostEvents?.length
    ? projectChatTimeline(transcript, hostEvents.map(event => ({ ...event, afterMessageId: anchors.current.get(event.message.id) ?? null })))
    : transcript, [transcript, hostEvents]);
  // The composer offers the coding agent's models; a change applies from the next turn
  useEffect(() => {
    const controller = new AbortController();
    // Each model with its own description, its effort levels and the one it runs at by default, as the agent lists them
    void json<Page<{ id: string; name: string; description?: string; efforts: string[]; defaultEffort?: string; unavailable?: string; signIn?: string; default?: boolean }>>(agentApi(workspaceId, `/agents/${encodeURIComponent(session.agent)}/models?per_page=500`), { signal: controller.signal })
      .then(page => setModels(page.data.map(choice => ({ value: choice.id, name: choice.name, description: choice.description ?? "", efforts: choice.efforts,
        ...(choice.defaultEffort ? { effort: choice.defaultEffort } : {}), ...(choice.unavailable ? { unavailable: choice.unavailable } : {}),
        ...(choice.signIn ? { signIn: choice.signIn } : {}), ...(choice.default ? { isDefault: true } : {}), icon: AiMagicIcon }))),
        // An agent that can't list its models (signed out, say) offers none; the composer then offers its sign-in where it has one
        () => { if (!controller.signal.aborted) setModels([]); });
    return () => controller.abort();
  }, [workspaceId, session.agent, modelsRead]);
  /** A model or effort change, saved on the session; it applies from the next turn (D26) */
  async function changeSession(change: { model?: string; effort?: string | null }) {
    setModelChanging(true);
    setFailure(undefined);
    try {
      const saved = await json<Session>(agentApi(workspaceId, `/sessions/${encodeURIComponent(session.id)}`), {
        method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(change),
      });
      setModel(saved.model);
      setEffort(saved.effort);
      if (needsLogin && change.model && change.model === saved.model) acknowledgeLoginFailure();
    } catch (cause) {
      if (needsLogin) setCheckError("Could not change the model. Try again or choose another agent.");
      else setFailure({ error: cause, operation: "send" });
    }
    finally { setModelChanging(false); }
  }
  function changeModel(next: string) {
    if (next === model) return;
    // An effort the next model does not take is cleared, so it runs at its own default
    const levels = models.find(choice => choice.value === next)?.efforts ?? [];
    void changeSession({ model: next, ...(effort && !levels.includes(effort) ? { effort: null } : {}) });
  }
  async function send(message: string, selected: File[]) {
    if (!message.trim() && !selected.length) return;
    setFailure(undefined);
    // Eve shows the message at once and marks it failed if it isn't accepted; the composer needn't wait
    void agent.send(await chatMessageContent(message, selected))
      .catch(cause => setFailure({ error: cause, operation: "send", file: selected[0]?.name }));
  }
  async function answer(answers: Record<string, AskUserAnswer>) {
    setFailure(undefined);
    try {
      await agent.respond(Object.values(answers).map(item => ({
        interactionId: item.questionId,
        ...(item.selectedIds[0] ? { optionId: item.selectedIds[0] } : {}),
        ...(item.otherText ? { text: item.otherText } : {}),
      })));
    } catch (cause) { setFailure({ error: cause, operation: "answer" }); }
  }
  const selectedAgent = codingAgents.find(choice => choice.value === session.agent)
    ?? { value: session.agent, name: session.agent, icon: AiBrain01Icon };
  // Native crashes in a row: the second also offers another agent
  const crashes = useRef(0);
  const counted = useRef<unknown>(undefined);
  if (agent.error && counted.current !== agent.error) {
    counted.current = agent.error;
    crashes.current = classifyTurnFailure({ code: agent.error.name, message: agent.error.message }) === "native-crash" ? crashes.current + 1 : 0;
  }
  const problem = failure ? chatFailure(failure.error, { operation: failure.operation, file: failure.file, agentName: session.agent, crashes: crashes.current, picked })
    : agent.error ? chatFailure(agent.error, { operation: "send", agentName: session.agent, crashes: crashes.current, picked }) : undefined;
  const shown = !failure && turn && turn === reconnected && problem?.kind === "alert" && problem.actions.includes("login") ? undefined : problem;
  const readOnly = Boolean(session.readOnly);
  const needsLogin = !readOnly && shown?.kind === "alert" && shown.actions.includes("login");
  if (controls) controls.current = needsLogin || readOnly ? null : { send: text => { void send(text, []); } };
  useEffect(() => {
    if (!needsLogin || !signIn.needed || signIn.dialog.open || checking) return;
    const check = () => { void reconnect(); };
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }, [needsLogin, signIn.needed, signIn.dialog.open, checking, turn]);
  // A conversation Eve can't continue is replaced; a missing one, or one whose agent is no longer selected, opens the default again;
  // a picked one whose agent another tab switched away asks to switch back. A read-only conversation only reads.
  const recovery = !shown || readOnly ? undefined : shown.kind === "replace" ? "ended" : shown.kind === "confirm-switch" ? (onSwitchRequest ? "switch" : "reload")
    : shown.kind === "default-open" ? "reload" : undefined;
  const handled = useRef(false);
  useEffect(() => {
    if (handled.current || !recovery) return;
    handled.current = true;
    if (recovery === "ended") onEnded();
    else if (recovery === "switch") onSwitchRequest?.(session.agent);
    else onReload();
  }, [recovery]);
  // A read-only conversation ended in Eve; once its stream is gone (410 session_expired) it can't be read either (D33)
  const errorCode = (agent.error as { code?: unknown } | undefined)?.code;
  const expired = readOnly && (errorCode === "session_expired" || (agent.error as { status?: unknown } | undefined)?.status === 410);
  const readOnlyNotice = !readOnly ? null : <div role="status" className="flex flex-wrap items-center gap-2 text-sm">
    <span>{expired ? "This conversation is no longer available." : "This conversation has ended."}</span>
    {expired ? <UIXButton size="sm" variant="secondary" onClick={onLeaveReadOnly}>Open the current conversation</UIXButton>
      : <UIXButton size="sm" variant="secondary" onClick={onContinue}>Continue in a new conversation</UIXButton>}
  </div>;
  // A turn that is working or waiting on the learner keeps its model (D26)
  const turnOpen = activeTurn(agent.view) !== undefined;
  // A typed message answers the first open question (Eve docs tools/human-in-the-loop.md), which the hint says (decision 15)
  const hint = sensei && openInteractions(agent.view).length > 0 ? "Answer Sensei's question above, or type your answer" : placeholder;
  return <><AuthoringChat embedded={embedded} agent={selectedAgent} agents={agents} onAgentChange={onAgentChange} agentChanging={agentChanging} placeholder={hint} messages={messages}
    earlier={earlier.data?.messages}
    retryEarlier={earlier.isError || earlier.data?.incomplete ? () => { void earlier.refetch(); } : undefined}
    readOnly={readOnly}
    fragments={fragments} onHighlight={onHighlight}
    status={agent.status === "busy" ? "streaming" : "ready"} busy={agent.status === "resuming"}
    // Eve takes no input until the session has caught up
    inputDisabled={agent.status === "resuming"}
    model={model} models={models} effort={effort} modelChanging={modelChanging || checking || turnOpen} onModelChange={changeModel}
    onEffortChange={next => { if (next !== effort) void changeSession({ effort: next ?? null }); }}
    value={value} onValueChange={onValueChange} attachments files={files} onFilesChange={onFilesChange}
    onSend={send} onStop={() => { setFailure(undefined); void agent.cancel().catch(cause => setFailure({ error: cause, operation: "cancel" })); }} onAnswer={answer}
    error={failureView(shown, session.agent)} notice={readOnlyNotice ? <>{notice}{readOnlyNotice}</> : notice}
    onRetryLoad={shown?.kind === "alert" ? () => { setFailure(undefined); onReload(); } : undefined}
    {...(signIn.available && !readOnly ? { onSignIn: signIn.show, signInNeeded: signIn.needed,
      ...(needsLogin && { onReconnect: reconnect, checking: checking || modelChanging || agentChanging, checkError }) } : {})} />
    <AgentSignIn agent={{ name: selectedAgent.name }} {...signIn.dialog} />
  </>;
}
