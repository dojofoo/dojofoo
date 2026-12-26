// Only a Courses composer provides these slots. Leave other composers and incomplete layouts to Roam.
import type { SessionId } from "@earendil-works/pi-roam/v1";
import { builtInKindOf } from "@earendil-works/pi-roam/v1/providers";
import type { ModelChoiceOrNull } from "@earendil-works/pi-roam/v1/sessions";
import {
  AddIcon, CheckIcon, ChevronRightIcon, CloseIcon, ComputerIcon, FolderIcon, FolderOpenIcon, HistoryIcon, HomeIcon, SearchIcon,
  createPortal, useThings, useKeyMatch,
} from "@earendil-works/pi-roam/v1/web";
import { ProviderMark } from "@earendil-works/pi-roam/v1/web/providers";
import { messages } from "../messages.ts";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { SessionComposer, type SessionComposerHandle, type ComposerFooterViewProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { type RefObject, createContext, useCallback, useContext, useLayoutEffect, useRef, useState } from "react";
import { AiBrain01Icon, Icon } from "../dist/uix.js";
import { ArrowRight01Icon, Cancel01Icon, CommandSearchIcon, ComputerRegular, Folder01Icon, FolderOpenIcon as FolderOpenIconDojo, HistoryRegular, Home01Icon, PlusSignIcon, Tick02Icon } from "../dist/uix.js";

type Chat = { session: SessionId; model: ModelChoiceOrNull };
const Footer = createContext<Chat & {
  setControls(node: HTMLDivElement | null): void;
  controls: HTMLElement | null;
  usage: HTMLElement | null;
} | null>(null);

export function CourseComposer({ session, conversation, model, missing, canSend, beforeSend, composer }: Chat & {
  conversation: ConversationKey;
  missing: boolean;
  canSend: boolean;
  beforeSend?: (() => Promise<boolean>) | undefined;
  composer: RefObject<SessionComposerHandle | null>;
}) {
  const [controls, setControls] = useState<HTMLElement | null>(null);
  const [usage, setUsage] = useState<HTMLElement | null>(null);
  const card = useRef<HTMLDivElement>(null);
  // SessionComposer owns submission. Defer just its send gesture while a kata save is outstanding.
  const send = useKeyMatch({ id: "pi.transcript.send", title: messages.message("title") });
  const queue = useKeyMatch({ id: "pi.transcript.queue", title: messages.message("title") });
  const sendPhase = useRef<"idle" | "saving" | "replaying">("idle");
  async function saveFirst(event: React.SyntheticEvent, resume: () => void) {
    if (sendPhase.current === "replaying" || !beforeSend) return;
    event.preventDefault();
    event.stopPropagation();
    if (sendPhase.current === "saving") return;
    sendPhase.current = "saving";
    try {
      if (await beforeSend() && card.current) {
        sendPhase.current = "replaying";
        resume();
      }
    } finally { sendPhase.current = "idle"; }
  }
  return <>
    <div ref={setUsage} className="flex items-center justify-end gap-2 px-1 text-xs text-(--muted) [&_[data-sessions-location]]:size-7! [&_[data-sessions-location]_svg]:size-4! [&_[data-sessions-location]]:corner-squircle [&_[data-sessions-location]]:rounded-[calc(6px*var(--squircle-factor))]! [&_[data-sessions-location]]:before:bg-transparent! [&_[data-sessions-location]:hover]:bg-(--hover)!" />
    <div ref={card} data-dojo-composer="" data-await-composer={canSend || undefined} data-missing={missing || undefined}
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
      [&_[data-composer-footer]:empty]:hidden! [&_[data-composer-send]]:order-2!
      [&_[data-composer-field]_span:has([data-composer-send])]:order-2
      [&_[data-composer-field]]:bg-transparent! [&_[data-composer-field]]:border-0! [&_[data-composer-field]]:shadow-none!
      [&_[role=textbox]]:text-[length:var(--fs-subtitle)]! [&_[role=textbox]]:outline-none!
      [&_[data-providers-model-trigger]]:font-[550]! [&_[data-providers-model-trigger]]:text-(--ink)! [&_[data-provider-mark]]:pointer-events-none [&_[data-provider-mark]]:order-first [&_[data-provider-mark]]:shrink-0
      [&_[data-composer-attach]]:w-7! [&_[data-composer-attach]]:px-0!
      [&_[data-composer-send]]:rounded-full! [&_[data-composer-send]]:bg-(--ink)! [&_[data-composer-send]]:text-(--page)!">
      <Footer.Provider value={{ session, model, controls, usage, setControls }}>
        <SessionComposer key={conversation} session={session} conversation={conversation} ref={composer} />
      </Footer.Provider>
    </div>
  </>;
}

export function PickerSlot() {
  const slots = useContext(Footer);
  const attach = slots?.setControls;
  const mount = useCallback((node: HTMLDivElement | null) => {
    // Older Roam composers autofocus on mount even while the learner types in an
    // activity. Protect just that initial focus attempt, before the next input.
    const card = node?.closest<HTMLElement>("[data-dojo-composer]");
    if (card && document.activeElement instanceof HTMLIFrameElement) {
      card.inert = true;
      setTimeout(() => { card.inert = false; }, 0);
    }
    attach?.(node);
  }, [attach]);
  return slots ? <div ref={mount} className="order-1 flex min-w-0 flex-1 items-center gap-0.5" /> : null;
}

export function CourseFooter(props: ComposerFooterViewProps) {
  const slots = useContext(Footer);
  if (!slots?.controls || !slots.usage) return <props.BuiltIn {...props} />;
  return <>
    {createPortal(props.pickers, slots.controls)}
    <PickerIcons session={slots.session} model={slots.model} controls={slots.controls} />
    {createPortal(<>{props.location}{props.figures}<LocationIcons usage={slots.usage} /></>, slots.usage)}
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

function LocationIcons({ usage }: { usage: HTMLElement }) {
  const samples = useRef<HTMLSpanElement>(null);
  const [targets, setTargets] = useState<[Element, number][]>([]);
  useLayoutEffect(() => {
    const icons = new Map(Array.from(samples.current!.children, (svg, index) => [svg.innerHTML, index]));
    let popup: Element | null;
    const sync = () => {
      const next: [Element, number][] = [];
      const button = usage.querySelectorAll("[data-sessions-location] svg:first-child");
      for (const svg of [...button, ...(popup?.querySelectorAll("svg:first-child") ?? [])]) {
        const index = icons.get(svg.innerHTML);
        if (index !== undefined) next.push([svg.parentElement!, index]);
      }
      setTargets(old => old.length === next.length && next.every(([el, i], n) => old[n]?.[0] === el && old[n]?.[1] === i) ? old : next);
    };
    const menu = new MutationObserver(sync);
    const watch = () => {
      menu.disconnect();
      popup = document.querySelector("[data-base-ui-portal] [data-command-menu]");
      if (popup) menu.observe(popup, { childList: true, subtree: true, attributes: true, attributeFilter: ["d"] });
      sync();
    };
    const portals = new MutationObserver(watch);
    portals.observe(document.body, { childList: true });
    portals.observe(usage, { childList: true, subtree: true });
    watch();
    return () => { portals.disconnect(); menu.disconnect(); };
  }, [usage]);
  return <>
    <span ref={samples} hidden>{locationIcons.map(([Source], i) => <Source key={i} />)}</span>
    {targets.map(([el, index]) => {
      const Glyph = locationIcons[index]![1];
      return createPortal(<span data-dojo-glyph="" aria-hidden="true"><Glyph size={16} color="currentColor" /></span>, el);
    })}
  </>;
}

function PickerIcons({ session, model, controls }: Chat & { controls: HTMLElement }) {
  const [trigger, setTrigger] = useState<HTMLElement | null>(null);
  const [effort, setEffort] = useState<HTMLElement | null>(null);
  const things = useThings(session);
  const row = things.kind === "ready" && things.rows.find(item => String(item.thing) === model?.provider);
  const family = model?.model.split(/[-/]/)[0];
  const mark = family && builtInKindOf(({ gpt: "openai", claude: "anthropic", gemini: "google" } as Record<string, string>)[family] ?? family);
  const icon = mark ? <ProviderMark kind={mark.name} size="16px" labelled />
    : row && <ProviderMark kind={row.kind} name={row.name} size="16px" labelled />;
  useLayoutEffect(() => {
    const sync = () => {
      setEffort(controls.querySelector<HTMLElement>("[data-providers-thinking]"));
      setTrigger(controls.querySelector<HTMLElement>("[data-providers-model-trigger]"));
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(controls, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [controls]);
  return <>
    {effort && createPortal(<span aria-hidden="true" className="pointer-events-none order-first flex shrink-0"><Icon icon={AiBrain01Icon} size={16} /></span>, effort)}
    {trigger && icon && createPortal(icon, trigger)}
  </>;
}
