import { PI_WORKSPACE, sessionOf, type SessionId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { type Access, useAction, useCommandKeys, useHeld, useMessageText, useRegistry, useThings, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { OpenMenu } from "@earendil-works/pi-roam/v1/web/commands";
import { useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { useMainConversation } from "@earendil-works/pi-roam/v1/web/sessions";
import { SessionParts } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useState, type ReactNode } from "react";
import { HomeBrand, CourseWindow } from "./navigation.tsx";
import { ChatShell, Chat, InspectorSlot, type ActiveChat, pendingChat } from "./chat.tsx";
import { CodeBlock, AgentChatWorkspace, BackIcon, BubbleChatIcon, File02Icon, PictureInPictureOnIcon, Button, Icon, EditorFrame, EditorTabs, editorAppearance, useEditorScheme, runViewTransition } from "../dist/uix.js";
import { Inventory } from "../own.ts";

export function ToolsApp({ current, back }: { current?: ActiveChat; back: () => void }) {
  const active = useWorkspace(current?.session, ["info", "activity"]);
  const root = useWorkspace(current ? undefined : PI_WORKSPACE, ["children"]);
  if (current && active.kind === "ready") {
    const { info, activity } = active.held.data;
    if (info.present && info.private && info.kind === SessionWorkspace.name)
      return <Workspace course authoring={!!current.authoring} back={back} key={current.session} session={current.session} updated={activity.touchedAt} />;
  }
  const sessions = root.kind === "ready" ? root.held.data.children.rows.filter(row =>
    row.kind === SessionWorkspace.name && row.name === "Dojo Tools" &&
    row.presence.kind === "present" && row.presence.access.private) : [];

  if ((current ? active : root).kind === "loading") return "Loading Courses…";
  if (root.kind === "failed") return root.error;
  const row = sessions[0];
  if (sessions.length !== 1 || row?.presence.kind !== "present") return <div className="ui-as grid h-full place-content-center gap-4 bg-(--page) text-(--ink)">
    {current ? "Chat session unavailable." : "Open a lesson and choose Inspect Sensei in search to view its chat tools."}
    <Button onClick={back}>Back to courses</Button></div>;
  return <Workspace course={false} authoring={false} back={back} key={row.workspace} session={sessionOf(row.workspace)} updated={row.presence.touchedAt} />;
}

const tabs = ["Chatbot", "Context", "Plugin window"].map(path => ({ path, label: path }));
function Workspace({ session, updated, course, authoring, back }: { authoring: boolean; session: SessionId; updated: number; course: boolean; back: () => void }) {
  const shortcut = useCommandKeys(OpenMenu);
  const [tab, setTab] = useState("Chatbot");
  function select(next: string) {
    if (next === tab) return;
    const index = (name: string) => tabs.findIndex(t => t.path === name);
    runViewTransition(() => setTab(next), "ui-tab", index(next) > index(tab) ? "ui-forward" : "ui-back");
  }
  const scheme = useEditorScheme();
  const conversation = useMainConversation(session);
  const items = tabs.map(({ path, label }, i) => ({ id: path, label, marker: "0" + (i + 1) }));
  return <CourseWindow>
    <AgentChatWorkspace workspace="Dojo" sidebarWidth="18rem" showFooter={false} askAssistant={false}
      brand={<HomeBrand />}
      navigationTransition={false} navigation={[{ id: "learn", heading: "Courses", items }]} active={tab} onNavigate={select}
      commandShortcut={shortcut?.split(/\+|(?<=⌘)/)}
      commands={[{ id: "learn", label: "Courses", commands: items.map((item, index) => ({
        ...item, icon: <Icon icon={[BubbleChatIcon, File02Icon, PictureInPictureOnIcon][index]!} size={16} />,
      })) }]} onCommand={select}
      crumbs={[{ label: authoring ? "Back to draft" : course ? "Back to lesson" : "Courses", icon: <Icon icon={BackIcon} size={14} />, onClick: back }, { label: tab }]}
      header={<span className="ui-as-chat__route ui-as-chat__speaker"><span className="ui-as-chat__dot" aria-hidden="true" /><b>{authoring ? "Kyoshi" : course ? "Sensei" : "Dojo Tools"}</b></span>}
      conversation={<ChatShell>{course ? <InspectorSlot /> :
        conversation.kind === "ready" ? <Chat session={session} conversation={conversation.main} /> :
        conversation.kind === "loading" ? pendingChat : "Chat unavailable."}</ChatShell>}
      editor={<EditorFrame flush appearance={editorAppearance(scheme)} className="h-full"
        tabs={<EditorTabs mode="learning" label="Courses" scheme={scheme} active={tab} onSelect={select} tabs={tabs} />}>
        <div key={tab} role="tabpanel" aria-label={tab}
          className="grid h-full auto-rows-min grid-cols-1 gap-5 overflow-auto p-5 text-[length:var(--fs-body)] leading-(--lh-body) select-text">
          {tab === "Plugin window" ? <WindowTools session={session} /> : conversation.kind === "ready" ?
            <Inspector key={conversation.main} session={session} conversation={conversation.main} updated={updated}
              context={tab === "Context"} /> : "Loading conversation…"}
        </div>
      </EditorFrame>} />
  </CourseWindow>;
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return <section className="grid grid-cols-1 gap-2">
    <h3 className="px-1 font-semibold">{title}</h3>
    <div className="overflow-hidden rounded-(--box-radius) bg-(--box-surface) [box-shadow:var(--box-shadow)] [corner-shape:squircle] *:border-b *:border-(--fluid-hairline) *:px-3 *:py-2 *:last:border-0">
      {children}
    </div>
  </section>;
}

type List = Awaited<ReturnType<Access<typeof Inventory, "configure">["list"]>>;

function Inspector({ session, conversation, updated, context }: {
  session: SessionId; conversation: ConversationKey; updated: number; context: boolean;
}) {
  const hold = useHeld(Inventory, { session }, []);
  const access = hold.kind === "ready" ? hold.held.can.configure : undefined;
  const { overlap, error } = useAction(access);
  const [list, setList] = useState<List>();
  useEffect(() => {
    if (!access) return;
    let active = true;
    void overlap(ctx => access.list({ conversation, context }, ctx)).then(result => {
      if (active && result.kind === "done") setList(result.value);
    });
    return () => { active = false; };
  }, [access, conversation, context, overlap, updated]);

  if (hold.kind === "loading") return "Loading tools…";
  if (hold.kind === "failed") return hold.error;
  if (!access) return "Editor access is required to inspect this conversation.";
  if (error || !list) return error ?? "Loading tools…";
  if (context) return <>
    <div><h2 className="font-semibold">Main chat · {list.model || "No model selected"}</h2>
      <p className="text-(--fluid-muted)">Pi builds the next request from this conversation. Browsing the inspector sends no messages.</p>
    </div>
    <Group title="System prompt">
      <p className="whitespace-pre-wrap wrap-anywhere">{list.prompt || "No prompt recorded yet. Send a message in chat to see Pi’s context here."}</p>
    </Group>
    <Group title="Tools in context"><p>{list.offered.join(", ") || "None recorded yet"}</p></Group>
    <Group title="Conversation text">
      {list.messages.length === 0 && <p>No messages yet</p>}
      {list.messages.map((m, i) => <details key={i}>
        <summary className="cursor-pointer">{m.role}</summary>
        <p className="whitespace-pre-wrap wrap-anywhere">{m.text || "No text"}</p>
      </details>)}
    </Group>
    <Group title="Configured prompt sections"><p className="font-mono text-xs wrap-anywhere">{list.sections.join(", ")}</p></Group>
  </>;
  const namespaces = Object.groupBy(list.code, tool => tool.name.split("__").slice(0, -1).join("__") || "Other");
  return <>
    <div><h2 className="font-semibold">Available to the chatbot</h2>
      <p className="text-(--fluid-muted)">Pi offers direct tools to the model. {list.code.length ? "Additional tools are available through code mode." : "Code mode is unavailable."}</p>
    </div>
    <Group title={"Direct tools · " + list.direct.length}>
      {list.direct.map(tool => <Tool key={tool.name} tool={tool} />)}
    </Group>
    <Group title={"Via code mode · " + list.code.length}>
      {Object.entries(namespaces).map(([name, tools]) => <details key={name}>
        <summary className="cursor-pointer font-mono text-xs wrap-anywhere marker:text-(--brand)">{name} · {tools?.length}</summary>
        <div className="grid gap-3 py-3 pl-4">{tools?.map(tool => <Tool key={tool.name} tool={tool} />)}</div>
      </details>)}
    </Group>
  </>;
}

function Tool({ tool }: { tool: List["direct"][number] }) {
  const [open, setOpen] = useState(false);
  return <details onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer font-mono text-xs wrap-anywhere marker:text-(--brand)">{tool.name}</summary>
    <p className="mt-2 whitespace-pre-wrap text-(--fluid-muted) wrap-anywhere">{tool.description}</p>
    {open && <CodeBlock code={tool.parameters} lang="json" />}
  </details>;
}

function WindowTools({ session }: { session: SessionId }) {
  const parts = useRegistry(SessionParts);
  const text = useMessageText();
  const things = useThings(session);
  const models = useSessionModels(session, "own");
  return <>
    <Group title="Providers available to this session">
      {models.kind === "ready" ? models.rows.map(row => <p key={row.provider}>{row.name} · {row.models.length} models</p>)
        : models.kind === "failed" ? models.error : models.kind === "unavailable" ? models.why : "Loading…"}
    </Group>
    <Group title="Session panes">
      {parts?.map(p => p.slot === "side" && p.opens === "menu" && <div key={p.part} className="flex items-center gap-2">
        <p.icon />{text(p.title)}
      </div>)}
    </Group>
    <Group title="Your permissions in this session">
      {things.kind === "ready" ? things.rows.filter(row => row.available && !row.hidden && !row.blocked).map(row =>
        <div key={row.thing} className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span>{row.name}</span><span className="text-(--fluid-muted)">{row.ticks.join(", ")}</span>
        </div>
      ) : things.kind === "failed" ? things.error : things.kind === "loading" ? "Loading…" : "Unavailable"}
    </Group>
  </>;
}
