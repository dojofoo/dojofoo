// Only a Courses composer provides these slots. Leave other composers and incomplete layouts to Roam.
import type { SessionId } from "@earendil-works/pi-roam/v1";
import { builtInKindOf } from "@earendil-works/pi-roam/v1/providers";
import type { ModelChoiceOrNull } from "@earendil-works/pi-roam/v1/sessions";
import {
  AddIcon, CheckIcon, ChevronRightIcon, CloseIcon, ComputerIcon, FolderIcon, FolderOpenIcon, HistoryIcon, HomeIcon, SearchIcon,
  createPortal, useThings,
} from "@earendil-works/pi-roam/v1/web";
import { ProviderMark } from "@earendil-works/pi-roam/v1/web/providers";
import type { ComposerFooterViewProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState } from "react";
import { AiBrain01Icon, Icon } from "../dist/uix.js";
import { ArrowRight01Icon, Cancel01Icon, CommandSearchIcon, ComputerRegular, Folder01Icon, FolderOpenIcon as FolderOpenIconDojo, HistoryRegular, Home01Icon, PlusSignIcon, Tick02Icon } from "../dist/uix.js";

type Chat = { session: SessionId; model: ModelChoiceOrNull };
export const Footer = createContext<Chat & {
  setControls(node: HTMLDivElement | null): void;
  controls: HTMLElement | null;
  usage: HTMLElement | null;
} | null>(null);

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

export function LearnFooter(props: ComposerFooterViewProps) {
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
    {effort && createPortal(<span aria-hidden="true" className="order-first flex shrink-0"><Icon icon={AiBrain01Icon} size={16} /></span>, effort)}
    {trigger && icon && createPortal(icon, trigger)}
  </>;
}
