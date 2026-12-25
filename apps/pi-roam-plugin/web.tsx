import { uuidv7, defineFacet, PI_WORKSPACE, sessionOf, type SessionId, Translations } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { builtInKindOf } from "@earendil-works/pi-roam/v1/providers";
import { BuildingLogo } from "@earendil-works/pi-roam/v1/web/home";
import { HomeApp } from "@earendil-works/pi-roam/v1/home";
import { AgentConversation, ConversationChoice, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  AddIcon, CheckIcon, ChevronRightIcon, CloseIcon, ComputerIcon, FolderIcon, FolderOpenIcon, HistoryIcon, HomeIcon, SearchIcon,
  type Access, type AppProps, type RouteShape, appView, Components, componentOf, PiMark, createPortal, homePath, navigate, MenuBookIcon, pageHold, useAction, useCommand, useCommandKeys, useHeld,
  useMe, usePreHold, useKeyMatch, useLinkHref, useMessageText, usePageView, useRegistry, useThings, useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { OpenMenu } from "@earendil-works/pi-roam/v1/web/commands";
import { openModalRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { MeModalRoute, Theme, useChrome } from "@earendil-works/pi-roam/v1/web/chrome";
import { preferenceSection, profileRow, usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { ProviderMark, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { useMainConversation } from "@earendil-works/pi-roam/v1/web/sessions";
import { preHoldSessionComposer, AttachDrop, ComposerFooterView, type ComposerFooterViewProps, SessionParts, SessionComposer, type SessionComposerHandle, Transcript, TranscriptDock, toolCard, useMarkRead } from "@earendil-works/pi-roam/v1/web/transcript";
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentProps, type MouseEvent, type ReactNode } from "react";
import { surfaceTool, surfaceTree } from "./surface.ts";
import { Appearance, Avatar, dojo, Inventory, Library } from "./plugin.ts";
import { MarkdownEnginesProvider } from "@earendil-works/elanor-markdown/react";
import { ComposerSpinner, AppearanceSettings, AvatarUpload, HostedMode, usePageMode, LocalErrorPage, AgentQuestion, CodeBlock, highlightCode, useUiPreferences, resolveEditorScheme, HostedCourses, AgentChatWorkspace, AiBrain01Icon, BackIcon, BubbleChatIcon, File02Icon, PictureInPictureOnIcon, Button, CSPProvider, Icon, EditorFrame, EditorTabs, editorAppearance, schemes, codeColors, runViewTransition } from "./dist/uix.js";
import { ArrowRight01Icon, Cancel01Icon, CommandSearchIcon, ComputerRegular, Folder01Icon, FolderOpenIcon as FolderOpenIconDojo, HistoryRegular, Home01Icon, PlusSignIcon, Tick02Icon } from "./dist/uix.js";
import blackLogo from "./dist/dojofoo-black.svg?url";
import monoLogo from "./dist/dojofoo-mono.svg?url";
import "./dist/uix.css";

const CoursesApp = dojo.app("app");
type Trial = { run: string; lesson: string } | undefined;
const trialRoute: RouteShape<Trial> = {
  parse(parts) {
    if (!parts.length) return { value: undefined, inner: [] };
    const [kind, run, lesson] = parts;
    if (kind !== "~trial" || parts.length !== 3 || !run || !/^[a-f0-9-]{36}$/.test(run) || !lesson || !/^[\w-][\w.-]*$/.test(lesson)) return undefined;
    return { value: { run, lesson }, inner: [] };
  },
  format: trial => trial ? ["~trial", trial.run, trial.lesson] : [],
};
const messages = dojo.messages({ en: { title: "Courses", appearance: "Editor" } });
export default defineFacet((_host, self) => {
  self.contribute(Translations, messages.translations);
  appView(self, { id: CoursesApp, chrome: "app", title: messages.message("title"), icon: MenuBookIcon, component: LearnApp, route: trialRoute });
  pageHold(self, LearnTile);
  preferenceSection(self, { name: "dojo-appearance", title: messages.message("appearance"), icon: MenuBookIcon, component: DojoAppearance });
  profileRow(self, { slot: "profile", part: dojo.id("photo"), component: DojoPhoto });
  toolCard(self, "dojo_propose", {
    hasResult: call => call.status === "done" && call.args.kind === "object",
    result: ({ call }) => call.args.kind === "object" ? <Proposal input={call.args.value} /> : null,
  });
  toolCard(self, "dojo_context", {
    hasResult: call => call.status === "done" && call.args.kind === "object" && call.args.value.action === "practice.map",
    result: ProgressButton,
  });
  toolCard(self, "dojo_lesson_verify", {
    hasResult: call => call.status === "done",
    result: ({ call }) => <CheckResult output={call.output} />,
  });
  toolCard(self, "dojo_lesson_complete", {
    hasResult: call => call.status === "done",
    result: ({ call }) => <Completion session={call.session} />,
  });
  toolCard(self, "ask_question", {
    hasResult: call => call.status === "done" && call.args.kind === "object" && typeof call.args.value.question === "string",
    result: ({ call }) => call.args.kind === "object" ? <Question session={call.session}
      title={String(call.args.value.question)} options={call.args.value.options} /> : null,
  });
  toolCard(self, surfaceTool, {
    hasResult: call => call.status === "done",
    result: ({ call }) => <LearningCard input={call.args.kind === "object" ? call.args.value : null} />,
  });
  self.contribute(Components, [componentOf(ComposerFooterView, LearnFooter, { replaces: true })]);
});

type MentorProps = ComponentProps<typeof HostedCourses>["host"]["Mentor"];
const Exercise = createContext<Pick<ComponentProps<MentorProps>, "practice" | "aboveComposer" | "review" | "kata">>({});
const CurrentConversation = createContext<ConversationKey | undefined>(undefined);

function Proposal({ input }: { input: Record<string, unknown> }) {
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

function ProgressButton() {
  const { practice } = useContext(Exercise);
  return practice ? <Button size="sm" onClick={practice.open}>{practice.title}</Button> : null;
}

function CheckResult({ output }: { output: string }) {
  const checked = useContext(Exercise).kata?.checked;
  useEffect(() => { checked?.(); }, [checked, output]);
  try {
    const report = JSON.parse(output);
    return <p>{report.passed} of {report.total} checks passed</p>;
  } catch { return null; }
}

function Completion({ session }: { session: SessionId }) {
  const { kata } = useContext(Exercise);
  if (!kata?.passed) return null;
  return <Question session={session} title="What would you like to do next?" completion
    options={kata.next ? ["Review", "Move on", "Pause"] : ["Review", "Pause"]} />;
}

function Question({ session, title, options, completion }: { session: SessionId; title: string; options: unknown; completion?: boolean }) {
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

function LearningCard({ input }: { input: unknown }) {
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

const dark = matchMedia("(prefers-color-scheme: dark)");
function watchTheme(update: () => void) {
  dark.addEventListener("change", update);
  return () => dark.removeEventListener("change", update);
}
function useMode() {
  const [theme] = usePreference(Theme);
  const systemDark = useSyncExternalStore(watchTheme, () => dark.matches);
  return theme === "system" ? (systemDark ? "dark" : "light") : theme;
}

function useAppearance() {
  const defaultMode = useMode();
  const [picked, setPicked] = usePreference(Appearance);
  const prefs = useAction();
  const mode = picked === "roam" ? defaultMode : picked;
  const { theme, density } = useUiPreferences();
  return { mode, theme, density, setMode: (next: "light" | "dark") => void prefs.overlap(ctx => setPicked(next, ctx)) };
}

function SettingsContent({ children }: { children: ReactNode }) {
  const appearance = useAppearance();
  const { mode, theme, density } = appearance;
  return <HostedMode.Provider value={appearance}><CSPProvider disableStyleElements>
    <div data-dojo-tools=""><div data-ui-theme={theme} data-ui-density={density} data-ui-derive={theme !== "dojofoo" ? "" : undefined}>
      <div className={mode}><div className="ui-as ui-account-appearance @container/ui-as-main py-3 text-(--ink)">{children}</div></div>
    </div></div>
  </CSPProvider></HostedMode.Provider>;
}

function DojoAppearance() {
  return <SettingsContent><AppearanceSettings /></SettingsContent>;
}

function DojoPhoto() {
  const me = useMe();
  const [avatar, setAvatar] = usePreference(Avatar);
  const prefs = useAction();
  const [error, setError] = useState("");
  async function saveAvatar(image?: Blob) {
    setError("");
    const value = image ? await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(image);
    }) : "";
    const result = await prefs.overlap(ctx => setAvatar(value, ctx));
    if (result.kind === "failed") throw new Error(result.error);
    return value;
  }
  if (me?.kind !== "person") return null;
  return <SettingsContent>
    <AvatarUpload name={me.name} src={avatar || undefined} outputSize={160} onUpload={saveAvatar}
      onRemove={() => void saveAvatar().catch(cause => setError(String(cause)))} />
    {error && <p role="alert">{error}</p>}
  </SettingsContent>;
}

// Home must capture the mounted shell, not the temporary connection screen.
let brandReady: (() => void) | undefined;

function slide(path: string, direction: "ui-forward" | "ui-back", event?: MouseEvent) {
  if (event && (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)) return;
  event?.preventDefault();
  runViewTransition(() => {
    navigate(path);
    if (direction === "ui-forward") return new Promise<void>(resolve => {
      const finish = () => {
        clearTimeout(timer);
        if (brandReady === finish) brandReady = undefined;
        resolve();
      };
      const timer = setTimeout(finish, 450);
      brandReady = finish;
    });
  }, "ui-host", direction);
}

// Home 1.10 accepts one extra pixel tile, already used by the tour. Keep the tour and link to our app.
function LearnTile() {
  const mode = useMode();
  const page = usePageView();
  const home = page.kind === "app" && page.app.id === HomeApp;
  const href = useLinkHref();
  const [tile, mount] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!home) return;
    const observer = new MutationObserver(find);
    function find() {
      const coding = document.querySelector<HTMLElement>('[data-home-app] [data-app-tile="coding"]');
      if (coding) {
        mount(coding);
        observer.disconnect();
      }
    }
    observer.observe(document.body, { childList: true, subtree: true });
    find();
    return () => { observer.disconnect(); mount(null); };
  }, [home]);
  const glyph = tile?.querySelector("[data-glyph]");
  const title = glyph?.nextElementSibling;
  if (!home || !tile?.parentElement || !glyph || !title) return null;
  return createPortal(
    <div data-dojo-tools="">
      <a href={href(homePath([], CoursesApp))} onClick={event => slide(homePath([], CoursesApp), "ui-forward", event)} className={tile.className + " no-underline"}>
        {/* The smaller golden section of the card's content width, capped at the glyph height. */}
        <span className={glyph.className + " w-[38.1966%]"}>
          <img alt="Dojo.foo" src={mode === "light" ? blackLogo : monoLogo} className="row-span-full h-full w-full object-contain object-left py-1 pr-2" />
        </span>
        <span className={title.className}>Courses</span>
        <span className={title.nextElementSibling?.className} />
      </a>
    </div>, tile.parentElement);
}

function HomeBrand() {
  useLayoutEffect(() => { brandReady?.(); }, []);
  const mode = usePageMode();
  const light = mode === "light";
  const home = homePath([], HomeApp);
  const href = useLinkHref();
  return <a data-dojo-brand="" className={`relative flex items-center gap-2 ${light ? "text-black [--semantic-color-logo-wordmark:black]" : "text-white [--semantic-color-logo-wordmark:white]"}`}
            href={href(home)} onClick={event => slide(home, "ui-back", event)} aria-label="Home">
            {/* Share Home's exact mark and keep the wordmark from Roam's intro canvas. */}
            <span className="absolute left-0 top-px"><PiMark size={16} /></span>
            <span className="flex h-5 w-[88px] shrink-0 items-center justify-center overflow-hidden [clip-path:inset(0_0_0_19px)] [&_canvas]:w-[98px]! [&_canvas]:shrink-0 [&_canvas]:-translate-y-0.5">
              <BuildingLogo key={mode} built onBuilt={() => {}} />
            </span>
            <span aria-hidden="true" className="text-sm font-normal">+</span>
            <img className="h-[22px] w-auto" alt="Dojo.foo" src={light ? blackLogo : monoLogo} />
          </a>;
}

type Mode = "light" | "dark";
type ActiveChat = { session: SessionId; authoring: boolean };
const ActiveMentor = createContext<(session?: ActiveChat) => void>(() => {});
function LearnApp({ route }: AppProps<Trial>) {
  const href = useLinkHref();
  const trial = route.value;
  useChrome(false);
  const me = useMe();
  const hold = useHeld(Library, {}, []);
  const access = hold.kind === "ready" ? hold.held.plain : undefined;
  const { overlap } = useAction(access);
  const [origin, setOrigin] = useState<string>();
  const [offline, setOffline] = useState<"reload" | "resume">();
  const [failure, setFailure] = useState<string>();
  const [start, setStart] = useState(false);
  const [inspect, setInspect] = useState(false);
  const [session, setSession] = useState<ActiveChat>();
  const [avatar] = usePreference(Avatar);
  const { mode, setMode, theme, density } = useAppearance();
  const root = useRef<HTMLDivElement>(null);
  useCommand(OpenMenu, () => {
    if (!inspect && !offline) root.current?.querySelector<HTMLButtonElement>('[aria-keyshortcuts="Alt+K"]')?.click();
  });
  useEffect(() => {
    if (!access || (origin && !offline) || location.hostname !== "127.0.0.1") return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function connect() {
      const result = await overlap(ctx => access!.open({ start }, ctx));
      if (!active) return;
      if (result.kind === "failed") setFailure(result.error);
      const url = result.kind === "done" ? result.value : "";
      if (url) {
        setOrigin(url);
        setOffline(undefined);
        setFailure(undefined);
      } else setOffline(previous => previous ?? "reload");
      if (start) setStart(false);
      else if (!url) timer = setTimeout(connect, 2500);
    }
    void connect();
    return () => { active = false; clearTimeout(timer); };
  }, [access, overlap, start, !!origin, offline]);
  const local = location.hostname === "127.0.0.1";
  const mounted = !!origin && !!access && me?.kind === "person" && local;
  const issue = !local ? "Open Pi Roam on 127.0.0.1 on the Dojo machine." :
    hold.kind === "failed" ? hold.error : failure;
  const back = () => setInspect(false);
  return <HostedMode.Provider value={{ mode, setMode }}>
    <div data-dojo-tools="" data-dojo-app={mode}><div className="contents" data-ui-theme={theme} data-ui-density={density} data-ui-derive={theme !== "dojofoo" ? "" : undefined}>
    <div style={{ ...codeColors(mode), colorScheme: mode }} className={mode + " relative h-full w-full"}>
      {/* Keep the lesson or draft editor alive behind recovery. The library reloads its queries on reconnect. */}
      {mounted && (offline !== "reload" || session) &&
        <div ref={root} hidden={inspect || !!offline} className="h-full w-full">
          <CSPProvider disableStyleElements><ActiveMentor.Provider value={setSession}>
            <HostedCourses key={origin + (trial?.run ?? "")} host={{
              initialPath: trial && "/learn/" + trial.run + "/" + trial.lesson,
              trial: (run, lesson) => href(homePath(trialRoute.format({ run, lesson }), CoursesApp)),
              user: { name: me.name, avatar: avatar || undefined, openSettings: () => openModalRoute(MeModalRoute, ["dojo-appearance"]) },
              brand: <HomeBrand />, Mentor, inspect: () => setInspect(true),
              asset: path => origin + path,
              async figure(query) {
                const result = await overlap(ctx => access.figure({ query }, ctx));
                return result.kind === "done" ? result.value : undefined;
              }, activity: origin + "/api/interactive/activity",
              async request(url, init) {
                init?.signal?.throwIfAborted();
                const path = url.startsWith(origin + "/") ? url.slice(origin.length) : url;
                const result = await overlap(ctx => access.request({ path, method: init?.method ?? "GET", body: String(init?.body ?? "") }, ctx));
                init?.signal?.throwIfAborted();
                if (result.kind !== "done") {
                  const probe = await overlap(ctx => access.open({ start: false }, ctx));
                  if (probe.kind === "done" && !probe.value) {
                    // A save can fail before the private chat has opened, including its initial file read.
                    const editing = init?.method === "PUT" || path.startsWith("/api/authoring/files/");
                    setOffline(previous => editing || previous === "resume" ? "resume" : "reload");
                  }
                  throw new Error("The course request failed. Please try again.");
                }
                const { body, status, type } = result.value;
                return new Response(status === 204 ? null : body, { status, headers: { "content-type": type } });
              },
            }} />
          </ActiveMentor.Provider></CSPProvider>
        </div>}
      {(!mounted || offline) && (
        !offline && !issue ?
          <div className="ui-as grid h-full place-content-center bg-(--panel) text-(--ink)">Opening courses…</div> :
          <div className="h-full overflow-auto">
            <LocalErrorPage brand={<HomeBrand />}
              description="Dojo couldn’t open your courses. This page reconnects automatically when Dojo is available."
              trace={issue || "The local Dojo server is unavailable."}
              actions={<>
                {local && access && <Button loading={start} onClick={() => setStart(true)}>Start Dojo</Button>}
                <Button variant="secondary" onClick={() => setInspect(true)}>Inspect Dojo Tools</Button>
              </>} />
          </div>)}
      {inspect && <div className="absolute inset-0 bg-(--page)"><ToolsApp mode={mode} current={session} back={back} /></div>}
    </div>
  </div></div></HostedMode.Provider>;
}

// Keep the same indicator through session creation, tool verification and Roam's first render.
function ChatShell({ children }: { children: ReactNode }) {
  return <div data-chat-shell="" className="relative flex min-h-0 min-w-0 flex-1 flex-col">
    <div role="status" aria-label="Loading chat" className="absolute inset-0 grid place-items-center text-(--muted)">
      <span className="motion-safe:animate-spin"><ComposerSpinner size={22} /></span>
    </div>
    {children}
  </div>;
}

const pendingChat = <span hidden data-chat-pending="" />;

function Mentor(props: ComponentProps<MentorProps>) {
  return <ChatShell><CourseChat {...props} /></ChatShell>;
}

function CourseChat({ run, lesson, ...exercise }: ComponentProps<MentorProps>) {
  const update = useContext(ActiveMentor);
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
    update(session ? { session, authoring } : undefined);
    return () => update(undefined);
  }, [session, authoring, update]);
  if (hold.kind === "failed") return hold.error;
  if (hold.kind === "unavailable") return hold.why ?? "Course chat unavailable.";
  if (!session) return error ?? pendingChat;
  return <Exercise.Provider value={exercise}><Tutor session={session} authoring={authoring} /></Exercise.Provider>;
}

function Tutor({ session, authoring }: { session: SessionId; authoring: boolean }) {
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
  const [verified, setVerified] = useState<ConversationKey>();
  const [refusal, setRefusal] = useState<string>();
  useEffect(() => {
    if (!access || !conversation) return;
    let active = true;
    void overlap(ctx => access.teach({ conversation }, ctx)).then(result => {
      if (!active || result.kind !== "done") return;
      const expected = authoring ? "dojo_draft,dojo_propose" : "ask_question,dojo_a2ui,dojo_context" + (coding ? ",dojo_lesson_complete,dojo_lesson_verify" : "");
      if (result.value.sort().join(",") === expected) setVerified(conversation);
      else setRefusal("The chat tools could not be isolated.");
    });
    return () => { active = false; };
  }, [access, conversation, overlap, authoring, coding]);
  if (hold.kind === "failed") return hold.error;
  if (main.kind === "failed") return main.error;
  if (main.kind === "unavailable" || hold.kind === "unavailable" || (hold.kind === "ready" && !access)) return "Course chat unavailable.";
  if (!conversation || verified !== conversation) return error ?? refusal ?? pendingChat;
  return <Chat session={session} conversation={conversation} />;
}

function ToolsApp({ mode, current, back }: { mode: Mode; current?: ActiveChat; back: () => void }) {
  const root = useWorkspace(PI_WORKSPACE, ["children"]);
  const sessions = root.kind === "ready" ? root.held.data.children.rows.filter(row =>
    row.kind === SessionWorkspace.name && (current ? row.workspace === current.session : row.name === "Dojo Tools") &&
    row.presence.kind === "present" && row.presence.access.private) : [];

  if (root.kind === "loading") return "Loading Courses…";
  if (root.kind === "failed") return root.error;
  const row = sessions[0];
  if (sessions.length !== 1 || row?.presence.kind !== "present") return <div className="ui-as grid h-full place-content-center gap-4 bg-(--page) text-(--ink)">
    {current ? "Chat session unavailable." : "Open a lesson and choose Inspect Sensei in search to view its chat tools."}
    <Button onClick={back}>Back to courses</Button></div>;
  return <Workspace mode={mode} course={!!current} authoring={!!current?.authoring} back={back} key={row.workspace} session={sessionOf(row.workspace)} updated={row.presence.touchedAt} />;
}

const tabs = ["Chatbot", "Context", "Plugin window"].map(path => ({ path, label: path }));
function Workspace({ mode: type, session, updated, course, authoring, back }: { authoring: boolean; mode: Mode; session: SessionId; updated: number; course: boolean; back: () => void }) {
  const shortcut = useCommandKeys(OpenMenu);
  const workspace = useRef<HTMLDivElement>(null);
  useCommand(OpenMenu, () => {
    // The native dialog restores the previously focused element on close.
    workspace.current?.querySelector<HTMLElement>('[data-composer-field] [role="textbox"]')?.focus({ preventScroll: true });
    workspace.current?.querySelector<HTMLButtonElement>('[aria-keyshortcuts="Alt+K"]')?.click();
  });
  const [tab, setTab] = useState("Chatbot");
  function select(next: string) {
    if (next === tab) return;
    const index = (name: string) => tabs.findIndex(t => t.path === name);
    runViewTransition(() => setTab(next), "ui-tab", index(next) > index(tab) ? "ui-forward" : "ui-back");
  }
  const scheme = schemes[type];
  const conversation = useMainConversation(session);
  const items = tabs.map(({ path, label }, i) => ({ id: path, label, marker: "0" + (i + 1) }));
  return <div ref={workspace} data-dojo-tools="">
    <div style={codeColors(type)} className={type + " h-full w-full min-w-0 [&_.base-ui-disable-scrollbar]:[scrollbar-width:none]"}>
      <CSPProvider disableStyleElements>
        <AgentChatWorkspace workspace="Dojo" sidebarWidth="18rem" showFooter={false} askAssistant={false}
          brand={<HomeBrand />}
          navigationTransition={false} navigation={[{ id: "learn", heading: "Courses", items }]} active={tab} onNavigate={select}
          commandShortcut={shortcut?.split(/\+|(?<=⌘)/)}
          commands={[{ id: "learn", label: "Courses", commands: items.map((item, index) => ({
            ...item, icon: <Icon icon={[BubbleChatIcon, File02Icon, PictureInPictureOnIcon][index]!} size={16} />,
          })) }]} onCommand={select}
          crumbs={[{ label: authoring ? "Back to draft" : course ? "Back to lesson" : "Courses", icon: <Icon icon={BackIcon} size={14} />, onClick: back }, { label: tab }]}
          header={<span className="ui-as-chat__route ui-as-chat__speaker"><span className="ui-as-chat__dot" aria-hidden="true" /><b>{authoring ? "Kyoshi" : course ? "Sensei" : "Dojo Tools"}</b></span>}
          conversation={<ChatShell>{course ? <Tutor session={session} authoring={authoring} /> :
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
      </CSPProvider>
    </div>
  </div>;
}

const Footer = createContext<{ controls: HTMLElement | null; usage: HTMLElement | null } | null>(null);

function LearnFooter(props: ComposerFooterViewProps) {
  const slots = useContext(Footer);
  if (!slots) return <props.BuiltIn {...props} />;
  return <>
    {slots.controls && createPortal(<div className="order-1 flex min-w-0 flex-1 items-center gap-0.5">
      {props.pickers}
    </div>, slots.controls)}
    {slots.usage && createPortal(<>{props.location}{props.figures}</>, slots.usage)}
  </>;
}

// Roam owns the location dialog and supplies no icon slot. Match its exported glyphs
// instead of depending on translated labels, folder names or a particular row order.
const locationIcons = [
  [CheckIcon, Tick02Icon], [HomeIcon, Home01Icon], [FolderIcon, Folder01Icon],
  [FolderOpenIcon, FolderOpenIconDojo], [HistoryIcon, HistoryRegular], [ComputerIcon, ComputerRegular],
  [AddIcon, PlusSignIcon], [ChevronRightIcon, ArrowRight01Icon], [CloseIcon, Cancel01Icon],
  [SearchIcon, CommandSearchIcon],
] as const;

function LocationIcons() {
  const samples = useRef<HTMLSpanElement>(null);
  const [targets, setTargets] = useState<[Element, number][]>([]);
  useLayoutEffect(() => {
    const icons = new Map(Array.from(samples.current!.children, (svg, index) => [svg.innerHTML, index]));
    const sync = () => {
      const next: [Element, number][] = [];
      for (const svg of document.querySelectorAll("[data-command-menu] svg:first-child, [data-sessions-location] svg:first-child")) {
        const index = icons.get(svg.innerHTML);
        if (index !== undefined) next.push([svg.parentElement!, index]);
      }
      setTargets(old => old.length === next.length && next.every(([el, i], n) => old[n]?.[0] === el && old[n]?.[1] === i) ? old : next);
    };
    const menu = new MutationObserver(sync);
    const watch = () => {
      menu.disconnect();
      const popup = document.querySelector("[data-command-menu]");
      if (popup) menu.observe(popup, { childList: true, subtree: true, attributes: true, attributeFilter: ["d"] });
      sync();
    };
    const portals = new MutationObserver(watch);
    portals.observe(document.body, { childList: true });
    watch();
    return () => { portals.disconnect(); menu.disconnect(); };
  }, []);
  return <>
    <span ref={samples} hidden>{locationIcons.map(([Source], i) => <Source key={i} />)}</span>
    {targets.map(([el, index]) => {
      const Glyph = locationIcons[index]![1];
      return createPortal(<span data-dojo-glyph="" aria-hidden="true"><Glyph size={16} color="currentColor" /></span>, el);
    })}
  </>;
}

function Chat({ session, conversation }: { session: SessionId; conversation: ConversationKey }) {
  const composer = useRef<SessionComposerHandle>(null);
  const [controls, setControls] = useState<HTMLElement | null>(null);
  const [trigger, setTrigger] = useState<HTMLElement | null>(null);
  const [effort, setEffort] = useState<HTMLElement | null>(null);
  const [usage, setUsage] = useState<HTMLElement | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const feed = useHeld(AgentConversation, { session, conversation }, []);
  const choice = useHeld(ConversationChoice, { session, conversation }, ["model"]);
  const things = useThings(session);
  const model = choice.kind === "ready" ? choice.held.data.model : null;
  const row = things.kind === "ready" && things.rows.find(item => String(item.thing) === model?.provider);
  const family = model?.model.split(/[-/]/)[0];
  const mark = family && builtInKindOf(({ gpt: "openai", claude: "anthropic", gemini: "google" } as Record<string, string>)[family] ?? family);
  const icon = mark ? <ProviderMark kind={mark.name} size="16px" labelled />
    : row && <ProviderMark kind={row.kind} name={row.name} size="16px" labelled />;
  const models = useSessionModels(session, "own");
  const missing = models.kind === "ready" && !models.rows.some(row => row.models.length);
  useLayoutEffect(() => {
    const node = card.current!;
    const sync = () => {
      setControls(node.querySelector("[data-composer-attach]")?.parentElement ?? null);
      setEffort(node.querySelector<HTMLElement>("[data-providers-thinking]"));
      setTrigger(node.querySelector<HTMLElement>("[data-providers-model-trigger]"));
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(node, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  const { aboveComposer, kata } = useContext(Exercise);
  // SessionComposer owns submission. Defer just its send gesture while a kata save is outstanding.
  const send = useKeyMatch({ id: "pi.transcript.send", title: messages.message("title") });
  const queue = useKeyMatch({ id: "pi.transcript.queue", title: messages.message("title") });
  const saving = useRef(false);
  const replay = useRef(false);
  async function saveFirst(event: React.SyntheticEvent, resume: () => void) {
    if (replay.current || !kata?.beforeSend) return;
    event.preventDefault();
    event.stopPropagation();
    if (saving.current) return;
    saving.current = true;
    try {
      if (await kata.beforeSend() && card.current) {
        replay.current = true;
        resume();
      }
    } finally { replay.current = saving.current = false; }
  }
  const scheme = resolveEditorScheme(useUiPreferences(), usePageMode());
  const highlighter = useMemo(() => {
    const highlight = async (code: string, language: string) =>
      (await highlightCode(code, language.toLowerCase(), scheme.theme.name)).tokens;
    return { highlight, draft: highlight, peek: () => undefined };
  }, [scheme.theme.name]);
  const { onShown } = useMarkRead(session);
  const loading = feed.kind === "loading" || choice.kind === "loading" || models.kind === "loading";
  return <div data-roam-chat="" data-chat-pending={loading || undefined} className="flex min-h-0 flex-1 flex-col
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
        {usage && <LocationIcons />}
        <div ref={setUsage} className="flex items-center justify-end gap-2 px-1 text-xs text-(--muted) [&_[data-sessions-location]]:size-7! [&_[data-sessions-location]_svg]:size-4! [&_[data-sessions-location]]:corner-squircle [&_[data-sessions-location]]:rounded-[calc(6px*var(--squircle-factor))]! [&_[data-sessions-location]]:before:bg-transparent! [&_[data-sessions-location]:hover]:bg-(--hover)!" />
        <div ref={card} data-await-composer={feed.kind === "ready" && !!feed.held.can.send || undefined} data-missing={missing || undefined}
          onClickCapture={event => {
            const button = (event.target as Element).closest<HTMLElement>("[data-composer-send],[data-composer-send-as]");
            if (button) void saveFirst(event, () => button.click());
          }}
          onKeyDownCapture={event => {
            const key = event.nativeEvent;
            const field = (event.target as Element).closest<HTMLElement>("[data-message]");
            if (!field || key.isComposing || event.defaultPrevented || field.hasAttribute("data-popup-open")) return;
            if (queue(key) || (send(key) && !matchMedia("(pointer: coarse)").matches))
              void saveFirst(event, () => field.dispatchEvent(new KeyboardEvent("keydown", key)));
          }}
          className="data-missing:[&_[data-composer-state]]:hidden! ui-as-composer__card corner-squircle px-1
          [&_[data-composer-footer]]:hidden! [&_[data-composer-send]]:order-2!
          [&_[data-composer-field]_span:has([data-composer-send])]:order-2
          [&_[data-composer-field]]:bg-transparent! [&_[data-composer-field]]:border-0! [&_[data-composer-field]]:shadow-none!
          [&_[role=textbox]]:text-[length:var(--fs-subtitle)]! [&_[role=textbox]]:outline-none!
          [&_[data-providers-model-trigger]]:font-[550]! [&_[data-providers-model-trigger]]:text-(--ink)! [&_[data-provider-mark]]:order-first [&_[data-provider-mark]]:shrink-0
          [&_[data-composer-attach]]:w-7! [&_[data-composer-attach]]:px-0!
          [&_[data-composer-send]]:rounded-full! [&_[data-composer-send]]:bg-(--ink)! [&_[data-composer-send]]:text-(--page)!">
          {effort && createPortal(<span aria-hidden="true" className="order-first flex shrink-0"><Icon icon={AiBrain01Icon} size={16} /></span>, effort)}
          {trigger && icon && createPortal(icon, trigger)}
          <Footer.Provider value={{ controls, usage }}>
            <SessionComposer key={conversation} session={session} conversation={conversation} ref={composer} />
          </Footer.Provider>
        </div>
      </TranscriptDock>
    </AttachDrop>
  </div>;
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
