import { type CSSProperties, useContext, useEffect, useRef, useState } from "react";
import { WorkspaceSettings } from "@dojofoo/uix/containers/learning-workspace";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { spring } from "@dojofoo/uix/lib/springs";
import { compile } from "tailwindcss";
import base from "tailwindcss/index.css?raw";
import { bootstrap, components } from "@dojofoo/course-sdk/runtime";
import { Button } from "@dojofoo/uix/components/button";
import type { CourseSection, CourseComponent } from "@dojofoo/components/server";
import type { InteractiveSnapshot } from "@/server/interactive/service";
import { courseAssetUrl } from "@/lib/course-asset-url";
import { CourseCredit } from "./course-credit";

type Structure = NonNullable<InteractiveSnapshot["structure"]>;
type Props = {
  view: NonNullable<CourseSection["view"]>;
  props: CourseComponent["props"];
  structure: Structure;
  workspace: string;
  course: string;
  busy: boolean;
  onSelect(id: string, view?: "introduction" | "activity", challengeId?: string): void;
  onRecorded(update: Pick<Structure["state"], "results" | "revisits">): void;
  onRefresh(): void;
  onModifier(id: string, active: boolean): void;
  onFinish(): void;
};

const url = (mime: string, text: string) => `data:${mime};charset=utf-8,${encodeURIComponent(text)}`;

// Build only the view's utilities, in this lazy chunk. No course module is imported into Dojo.
async function prepare(source: string, digest: string) {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(source)));
  if (Array.from(hash, b => b.toString(16).padStart(2, "0")).join("") !== digest) throw new Error("View changed");
  const utilities = await compile(base);
  const tokens = (components + "\n" + source).match(/[a-zA-Z0-9_:./%()[\]#,-]+/gu) ?? [];
  const candidates = new Set(tokens.filter(token => token.length <= 96));
  if (candidates.size > 4096) throw new Error("Too many view utilities");
  const css = utilities.build([...candidates]);
  const imports = { "@dojofoo/course-sdk/components": url("text/javascript", components) };
  const nonce = crypto.randomUUID();
  const document = `<!doctype html><html><head>
    <meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src data: 'nonce-${nonce}'; style-src data:; base-uri 'none'; form-action 'none'">
    <link rel="stylesheet" href="${url("text/css", css)}">
    <script type="importmap" nonce="${nonce}">${JSON.stringify({ imports })}</script>
    <script type="module" src="${url("text/javascript", bootstrap)}"></script>
    </head><body class="text-(--text)"><main></main></body></html>`;
  return { document, entry: url("text/javascript", source) };
}

function theme(frame: HTMLIFrameElement) {
  const style = getComputedStyle(frame);
  const names = ["--text", "--muted", "--brand", "--line", "--hover", "--surface-1", "--surface-2", "--surface-3", "--destructive", "--on-ink"];
  return { ...Object.fromEntries(names.map(name => [name, style.getPropertyValue(name)])),
    "--font-sans": style.fontFamily, "color-scheme": style.colorScheme };
}

type Prepared = Awaited<ReturnType<typeof prepare>>;
// Reuse only the verified document. Every activity still gets a fresh sandbox and port.
let prepared: { url: string; content: Prepared } | undefined;
function identity({ structure, view }: Props) {
  const { state, lesson, challenge } = structure;
  // Revisiting a challenge during its exit must not move a live iframe. Moving it reloads its document.
  const visit = state.events.findLast(event => event.type === "section.selected" || event.type === "practice.started");
  return [state.id, lesson!.id, view.digest, challenge?.id, state.practiceControl?.id, visit?.id].join("/");
}

export default function CourseView(props: Props) {
  const [shown, show] = useState<Props>();
  const reduce = useReducedMotion();
  const switching = shown && identity(shown) !== identity(props);
  const layers = switching ? [shown, props] : [props];
  return <div className="isolate grid min-h-0 grid-rows-[minmax(0,1fr)] overflow-clip">
    <AnimatePresence>
      {layers.map(layer => {
        const retiring = layer !== props;
        const visible = retiring || Boolean(shown && !switching);
        return <motion.div key={identity(layer)} className="col-start-1 row-start-1 flex min-h-0 flex-col"
          inert={retiring} aria-hidden={retiring} initial={{ opacity: 0 }} animate={{ opacity: visible ? 1 : 0 }}
          exit={{ opacity: 0 }} transition={reduce ? { duration: 0 } : spring.moderate}>
          <Activity {...layer} retiring={retiring} reveal={() => show(layer)} />
        </motion.div>;
      })}
    </AnimatePresence>
  </div>;
}

function Activity({ view, props, structure, workspace, course, busy, onFinish, onSelect, onRecorded, onRefresh, onModifier, retiring, reveal }:
  Props & { retiring: boolean; reveal(): void }) {
  const src = courseAssetUrl(view.source, null, workspace, course) + "&v=" + view.digest;
  const [frame, setFrame] = useState<Prepared | undefined>(() => prepared?.url === src ? prepared.content : undefined);
  const [phase, setPhase] = useState<"loading" | "active" | "failed">("loading");
  const [ready, setReady] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [reportError, setReportError] = useState(false);
  const [observationError, setObservationError] = useState(false);
  const [focusPrompt, setFocusPrompt] = useState("");
  const [dimOnBlur, setDimOnBlur] = useState(false);
  const [focused, setFocused] = useState(false);
  const [figure, setFigure] = useState<string | null>();
  const [figureEdge, setFigureEdge] = useState<{ bottom: number; height?: number }>();
  const [hideButton, setHideButton] = useState(false);
  const activity = useRef<HTMLIFrameElement>(null);
  const disconnect = useRef<(() => void) | null>(null);
  const lesson = structure.lesson!;
  const blurred = phase === "active" && Boolean(focusPrompt) && !focused;
  const dimmed = phase === "active" && dimOnBlur && !focused;
  const completed = structure.state.completed.includes(lesson.id);
  const optional = structure.course.children.find(chapter => chapter.optional && chapter.children.some(entry => entry.id === lesson.id));
  const lessons = optional?.children ?? structure.course.children.filter(chapter => !chapter.optional).flatMap(chapter => chapter.children);
  const next = lessons[lessons.findIndex(item => item.id === lesson.id) + 1];
  const canRevisit = next && !structure.locked?.includes(next.id);
  const challenge = structure.challenge;
  const replay = structure.state.practiceControl?.replay;
  const following = replay && lesson.challenges?.[lesson.challenges.findIndex(item => item.id === challenge?.id) + 1];
  const remaining = following || (!completed && lesson.challenges?.find(item => item.id !== challenge?.id && !structure.state.results?.[`${lesson.id}/${item.id}`]));
  const action = remaining ? "Next challenge" : structure.state.assignment?.resume
    ? structure.course.practice?.template?.challenges?.length === 1 ? "Return to course" : "Finish practice"
    : completed ? canRevisit ? "Next lesson" : null : next ? "Next lesson" : "Finish lesson";
  const advance = () => remaining ? onSelect(lesson.id, "activity", remaining.id)
    : completed && canRevisit ? onSelect(next.id, next.intro ? "introduction" : "activity") : onFinish();
  const settings = useContext(WorkspaceSettings);
  const refocus = useRef<(() => void) | null>(null);
  const current = useRef({ busy, action, advance, retiring, onModifier, settings });
  const channel = useRef<MessagePort | null>(null);
  useEffect(() => { current.current = { busy, action, advance, retiring, onModifier, settings }; });
  useEffect(() => {
    if (!settings.open) refocus.current?.();
  }, [settings.open]);
  useEffect(() => { channel.current?.postMessage({ action }); }, [action]);

  useEffect(() => {
    const controller = new AbortController();
    if (!frame) void fetch(src, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error("Missing view");
      const content = await prepare(await response.text(), view.digest);
      if (!controller.signal.aborted) {
        prepared = { url: src, content };
        setFrame(content);
      }
    }).catch(() => { if (!controller.signal.aborted) setPhase("failed"); });
    return () => { controller.abort(); disconnect.current?.(); disconnect.current = null; };
  }, [src]);
  useEffect(() => {
    if (!retiring && phase !== "loading") reveal();
  }, [phase, retiring]);
  useEffect(() => {
    if (phase === "failed") disconnect.current?.();
    if (phase !== "loading") return;
    const timeout = setTimeout(() => setPhase("failed"), 15000);
    return () => clearTimeout(timeout);
  }, [phase]);

  function connect(element: HTMLIFrameElement) {
    if (!frame || !element.contentWindow) return;
    if (disconnect.current) { disconnect.current(); setPhase("failed"); return; }
    const { port1, port2 } = new MessageChannel();
    channel.current = port1;
    const observer = new MutationObserver(() => port1.postMessage({ theme: theme(element) }));
    observer.observe(document.documentElement, { attributes: true });
    let queue = Promise.resolve();
    let pending = 0;
    let enabled = false;
    let active = false;
    let advancing = false;
    let recorded = !challenge || Boolean(structure.state.assignment?.resume && structure.state.assignment.locked);
    let keyboard = false;
    const variants = lessons.find(entry => entry.id === lesson.id)?.document.flatMap(node =>
      node.kind === "component" && node.name === "Description" && typeof node.props.when === "string" ? [node.props.when] : []) ?? [];
    for (const tab of Object.values(structure.course.practice?.settingsTabs ?? {})) variants.push(...Object.keys(tab));
    const preferences = { ...structure.preferences };
    function focusActivity() {
      if (!active || !keyboard || current.current.retiring || current.current.settings.open || !element.checkVisibility() || document.querySelector("dialog[open], [aria-modal=true], [role=dialog][data-open]")) return;
      if (document.activeElement?.closest("input, textarea, select, [contenteditable=true], [role=textbox]")) return;
      element.contentWindow?.focus();
    }
    refocus.current = focusActivity;
    function resume() {
      if (document.activeElement === document.body || document.activeElement === element) focusActivity();
    }
    window.addEventListener("focus", resume);
    port1.onmessage = ({ data }) => {
      if (current.current.retiring) return;
      if (data?.type === "openSettings") {
        if (active && document.activeElement === element && typeof data.tab === "string") current.current.settings.showTab?.(data.tab);
        return;
      }
      if (data?.type === "modifier") {
        if (active && !current.current.busy && typeof data.active === "boolean" &&
            structure.modifiers?.some(item => item.id === data.id && !item.disabled && item.active !== data.active)) {
          current.current.onModifier(data.id, data.active);
        }
        return;
      }
      if (data?.type === "keyboard") {
        setHideButton(data.hideButton === true);
        setDimOnBlur(data.dimOnBlur === true);
        if (typeof data.focusPrompt === "string") setFocusPrompt(data.focusPrompt.slice(0, 80));
      }
      if (data?.type === "focus") setFocused(data.focused === true);
      if (data?.type === "figureEdge" && Number.isFinite(data.bottom)) {
        const height = Number.isFinite(data.height) ? Math.min(72, Math.max(32, data.height)) : undefined;
        setFigureEdge({ bottom: data.bottom, height });
      }
      if (data?.type === "figure") {
        const frames = structure.course.credit?.frames;
        if (frames) setFigure(data.frame === null ? null :
          typeof data.frame === "string" && Object.hasOwn(frames, data.frame) ? frames[data.frame] : undefined);
        return;
      }
      if (data?.type === "mounted") {
        active = true;
        keyboard = data.keyboard === true;
        setPhase("active");
        focusActivity();
      }
      if (data?.type === "error") setPhase("failed");
      if (data?.type === "ready") {
        enabled = data.enabled === true;
        if (!enabled && challenge) recorded = false;
        setReady(enabled);
      }
      if (data?.type === "finish" && active && enabled && !advancing && document.activeElement === element) {
        advancing = true;
        void queue.then(() => {
          const latest = current.current;
          if (active && enabled && recorded && latest.action && !latest.busy) latest.advance();
          advancing = false;
        });
      }
      const attempt = data?.type === "result";
      const observation = data?.type === "observations";
      if (observation && (!structure.course.practice?.notify || structure.course.practice.view !== view.name)) return;
      if (!attempt && !observation && (data?.type !== "preferences" || !["lesson", "course", "challenge"].includes(data.scope))) return;
      const setError = observation ? setObservationError : attempt ? setReportError : setSaveError;
      const { values } = data;
      if (pending >= 8 || !values || typeof values !== "object" || Array.isArray(values) ||
        (!observation && Object.values(values).some(value => !["string", "boolean", "number"].includes(typeof value)))) {
        setError(true);
        return;
      }
      let body: string;
      try {
        body = JSON.stringify({ ...(!attempt && !observation && { scope: data.scope }), values, run: structure.state.id,
          control: structure.state.practiceControl?.id, challengeId: challenge?.id, ...(attempt ? { summary: data.summary, evidence: data.evidence } : {}),
          revision: structure.state.revision, lesson: lesson.id });
      } catch { setError(true); return; }
      if (body.length > 5000) { setError(true); return; }
      pending++;
      setSaving(true);
      queue = queue.then(async () => {
        const endpoint = `/api/workspaces/${encodeURIComponent(workspace)}/courses/${encodeURIComponent(course)}/interactive`;
        const response = await fetch(endpoint + (observation ? "/observations" : attempt ? "/attempts" : "/preferences"), {
          method: attempt || observation ? "POST" : "PUT", headers: { "content-type": "application/json" }, body });
        if (attempt && response.ok) {
          const { baselines, personalBest, ...update } = await response.json();
          recorded = true;
          if (active && Number.isSafeInteger(data.reportId)) port1.postMessage({ reportId: data.reportId, baselines, personalBest });
          if (active) onRecorded(update);
        } else if (!observation && active && response.ok && variants.length) {
          const scope = data.scope as "course" | "lesson" | "challenge";
          const changed = variants.some(key => key.startsWith(scope + ".") &&
            preferences[scope]?.[key.slice(scope.length + 1)] !== values[key.slice(scope.length + 1)]);
          preferences[scope] = values;
          if (changed) onRefresh();
        }
        setError(!response.ok);
      }).catch(() => setError(true)).finally(() => { if (--pending === 0) setSaving(false); });
    };
    disconnect.current = () => {
      active = false;
      refocus.current = null;
      window.removeEventListener("focus", resume);
      channel.current = null;
      observer.disconnect();
      port1.close();
    };
    // Opaque sandbox, transfer a capability only to this frame's trusted bootstrap.
    element.contentWindow.postMessage({ entry: frame.entry, props, theme: theme(element), action, challenge,
      preferences: structure.preferences ?? { lesson: {}, course: {} } }, "*", [port2]);
  }

  return <section className={`relative flex min-h-0 flex-1 flex-col justify-center gap-2 p-3 ${dimmed ? "cursor-text bg-black/55" : ""}`}
    onClick={event => {
      if (dimmed && !(event.target as Element).closest("a, button")) activity.current?.contentWindow?.focus();
    }}>
    <div className={`relative flex min-h-0 flex-1 flex-col justify-center gap-2 motion-safe:transition-[filter,opacity] ${blurred ? "blur-sm opacity-40" : ""}`}>
      {phase === "failed" ? <p role="alert">This activity could not load. Reopen the lesson to retry.</p> :
        frame && <iframe ref={activity} title={lesson.title} sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={frame.document}
          onLoad={event => connect(event.currentTarget)} className="min-h-0 w-full flex-1 border-0" />}
      {phase === "loading" && <p className="sr-only" role="status">Opening activity…</p>}
      {phase === "active" && structure.course.credit && figure !== null &&
        <div className={structure.course.credit.placement !== "top" ? "contents" :
          `absolute left-1/2 -translate-x-1/2 ${figureEdge === undefined ? "top-7" : "top-[clamp(var(--figure-height,5rem),var(--figure-edge),50%)] mt-1 -translate-y-full"}`}
          style={figureEdge === undefined ? undefined : { "--figure-edge": `${figureEdge.bottom}px`,
            "--figure-height": figureEdge.height && `${figureEdge.height}px` } as CSSProperties}>
          <CourseCredit credit={structure.course.credit} figure={figure} workspace={workspace} course={course} />
        </div>}
    </div>
    {blurred && <button type="button" className="absolute inset-0 cursor-text text-sm font-medium text-(--text)"
      onClick={() => activity.current?.contentWindow?.focus()}>{focusPrompt}</button>}
    {saveError && <p role="alert">Could not save your preferences. Change the option to try again.</p>}
    {reportError && <p role="alert">This result could not be saved. Retry the challenge to record it.</p>}
    {observationError && <p role="alert">Some practice observations could not be saved.</p>}
    {phase === "active" && !hideButton && ready && action && <div className="flex justify-end">
      <Button size="sm" variant="secondary" disabled={busy || saving || reportError || Boolean(challenge && !structure.state.results?.[`${lesson.id}/${challenge.id}`])}
        onClick={advance}>{completed || remaining ? action : "Finish lesson"}</Button>
    </div>}
  </section>;
}
