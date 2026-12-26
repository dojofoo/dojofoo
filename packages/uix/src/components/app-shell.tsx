import "../styles/app-shell.css";
import { Icon } from "./icon";
import { createContext, useContext, useEffect, useId, useLayoutEffect, useReducer, useRef, useState, type ReactElement, type ReactNode, type CSSProperties } from "react";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "motion/react";
import { Tooltip } from "radix-ui";
import { spring } from "../lib/springs";
import { fadeViewTransition, paneViewTransition } from "../lib/view-transition";
import { ScrollArea } from "./scroll-area";
import { NavigationLink } from "./navigation-link";
import { ResizablePanel, ResizablePanels } from "./arc/resizable-panels/resizable-panels";
import { Avatar } from "./arc/avatar/avatar";
import { SegmentedControl } from "./segmented-control";
import { useSetPageMode, usePageMode } from "../lib/ui-preferences";
import type { IconGlyph } from "../lib/icons";
import {
  ArrowDown01Icon,
  ArrowRight01Icon,
  ArrowUpDownIcon,
  Cancel01Icon,
  DashboardSquare02Icon,
  File02Icon,
  FilterIcon,
  Folder01Icon,
  FolderOpenIcon,
  GridViewIcon,
  LeftToRightListBulletIcon,
  PencilEdit02Icon,
  Search01Icon,
  SidebarLeftIcon,
  Tick02Icon,
  PlusSignIcon,
  UserIcon,
  SettingsFillIcon,
  HelpCircleIcon,
  Logout01Icon,
  Megaphone01Icon,
  DoneIcon,
  RevisitIcon,
  LockedIcon,
} from "../lib/icons";
import { FilterMenu, type FilterGroup, type FilterValue } from "./filter-menu";
import { SetupGuide, type SetupGroup } from "./setup-guide";

/*
 * App Shell – the frame every affectUI screen sits in, in a single file.
 * A sidebar on a gray page (workspace, menu, projects, what's new, onboarding progress, user) and the main
 * area as a rounded white panel. The sidebar collapses completely; its icon then waits in the top left corner.
 * Also exports the small parts the screens share: icon, tabs, search, toolbar tools, section heads,
 * empty state and file cards. Icons: Hugeicons free set (stroke, rounded).
 */

/** Hugeicons, stroke + rounded with a slightly heavier stroke */
/** A glyph from ~/lib/icons, drawn in the icon set that's switched on; without a stroke, the set's own */
export { Icon } from "./icon";

export type ShellNavItem = { label: string; icon: IconGlyph; /** Small number at the end, e.g. unread items */ count?: number };
/** A labelled list under the menu – replaces Projects when given */
export type ShellGroup = { label: string; items: ShellNavItem[]; /** Text shown while the list is empty */ empty?: string };
/** A row in the sidebar; with children it is a group that folds open */
export type ShellEntry = {
  id: string;
  label: string;
  icon?: IconGlyph;
  /** Short text in the icon's place, e.g. a lesson's number */
  marker?: string;
  /** Allow long curriculum titles to wrap while preserving their full accessible name. */
  lines?: 2;
  count?: number;
  /** Progress, shown at the row's end: done (a check in the brand's color), active (in progress, a ring) or locked
      (a locked folder – the row can't be opened) */
  state?: "done" | "active" | "locked" | "revisit";
  palette?: { color: string; foreground: string };
  /** Says why, in the row's tooltip and to screen readers – e.g. what unlocks it */
  note?: string;
  children?: ShellEntry[];
  /** Host-owned status and row actions; actions stay outside the navigation button. */
  status?: ReactNode;
  actions?: ReactNode;
  disabled?: boolean;
  /** A real destination; ordinary clicks delegate to the host, modified clicks remain native. */
  href?: string;
  /** Expandable context without granting navigation, including an upcoming lesson's goal. */
  preview?: ReactNode;
};
/** A block of rows, with an optional heading. Rows in one `layout` share a highlight that glides between them, so two
    sections with layouts of their own each keep one lit – a chapter and its lesson, say */
export type ShellSection = { id: string; heading?: string; actions?: ReactNode; items: ShellEntry[]; layout?: string; empty?: string; /** A changed identity uses the native menu transition for this section only. */ transitionKey?: string; /** Above the heading, e.g. the course card above its chapters */ before?: ReactNode };

export const defaultNav: ShellNavItem[] = [
  { label: "New chat", icon: PencilEdit02Icon },
  { label: "Folders", icon: Folder01Icon },
  { label: "Integrations", icon: DashboardSquare02Icon },
];

export const defaultProjects = ["Q3 Campaign", "Brand assets", "Hiring", "Research"];

/** Onboarding behind "Getting started" – shown in the library's Setup Guide */
export const defaultSetup: SetupGroup[] = [
  {
    id: "workspace",
    title: "Set up your workspace",
    tasks: [
      { id: "name", label: "Name your workspace", done: true },
      { id: "invite", label: "Invite your teammates" },
      { id: "connect", label: "Connect your first app" },
    ],
  },
  {
    id: "work",
    title: "Start working",
    tasks: [
      { id: "folder", label: "Create a folder" },
      { id: "chat", label: "Start your first chat" },
      { id: "upload", label: "Upload a file" },
    ],
  },
  {
    id: "profile",
    title: "Make it yours",
    tasks: [
      { id: "avatar", label: "Add a profile picture" },
      { id: "notify", label: "Choose your notifications" },
    ],
  },
];

/** Up to this width (of the app itself, not the window) the sidebar becomes a drawer */
const NARROW = 900;

const cheer = (pct: number) => (pct >= 100 ? "All done!" : pct >= 60 ? "Almost there!" : pct > 0 ? "Great start!" : "Let's go!");

export type AppShellProps = {
  children: ReactNode;
  /** Full-height workspaces own their scrolling panes. */
  scrollMain?: boolean;
  /** Label of the menu item or project that is open */
  active?: string | string[];
  /** Called with the label of a menu item or project when it is clicked */
  onNavigate?: (label: string) => void;
  /** Disable when the application's router owns the page transition. */
  navigationTransition?: boolean;
  workspace?: string;
  user?: { name: string; avatar?: string; /** Under the name in the account menu */ email?: string };
  nav?: ShellNavItem[];
  projects?: string[];
  /** Lists under the menu instead of Projects, e.g. Tools or Pipelines */
  groups?: ShellGroup[];
  /** Tasks behind "Getting started" */
  setup?: SetupGroup[];
  /** Getting started stays open – no summary, no closing – and follows the tasks as they're done (e.g. during the app's
      own setup) */
  setupPinned?: boolean;
  /** The account menu at the sidebar's foot – none yet before onboarding */
  showUser?: boolean;
  /** Native account routes; omitted callbacks retain the Pages preview behavior. */
  onProfile?: () => void;
  onSettings?: () => void;
  /** Host account sections, opened inside the workspace so its content stays mounted. */
  loadAccountPage?: () => Promise<typeof import("./settings-billing").SettingsContent>;
  onLogin?: () => void;
  onLogout?: () => void;
  /** Names the menu that's showing (e.g. "dashboard", a course's id); when it changes, the old rows swipe out to the right
      and the new ones in from the left. Pages that name the same menu share it: moving between them, it stays put */
  navigationKey?: string;
  /** Project-specific navigation below the main menu. */
  sidebar?: ReactNode;
  showFooter?: boolean;
  showOnboarding?: boolean;
  brand?: ReactNode;
  sidebarWidth?: string;
  /** Folded to the icon rail: the host's, when its pages share one sidebar (else the shell keeps its own, open at first) */
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  /** The sidebar's search button, e.g. to open a command menu */
  onSearch?: () => void;
  /** The sidebar's rows by section – replaces nav, groups and projects. Rows report their id to onNavigate */
  navigation?: ShellSection[];
  expandedGroups?: Record<string, boolean>;
  onExpandedGroupsChange?: (groups: Record<string, boolean>) => void;
  /** The "New in …" cards above Getting started */
  showNews?: boolean;
  /** A column right of the main panel, on the page surface instead of inside the panel */
  aside?: ReactNode;
  /** Initial track sizes of the main panel and the aside, e.g. "1.618fr 1fr" */
  asideColumns?: string;
  /** Known editor/conversation shares for server-rendered illustrations, before browser measurement. */
  initialPaneSizes?: [number, number];
  /** Show the drawer in the desktop aside, joining it visually to the main window. */
  asideCovered?: boolean;
  /** Hide the desktop aside while retaining its resized width and mounted conversation. */
  asideHidden?: boolean;
  /** Narrow only: the aside is in view – it slides in from the right and pushes the main panel left */
  asideOpen?: boolean;
  /** Narrow only: asks to put the aside away, e.g. after a tap on the panel it pushed aside */
  onAsideOpenChange?: (open: boolean) => void;
  /** Narrow only: a drawer from the right, the sidebar's mirror – e.g. settings that sit in the panel when it's wide.
      Screens read `useShellNarrow()` to show the wide version in its place */
  drawer?: ReactNode;
  drawerOpen?: boolean;
  onDrawerOpenChange?: (open: boolean) => void;
  className?: string;
};

/** In the rail every row is an icon, so it names itself in a tooltip; open, the label does that */
function RailTip({ enabled, label, note, children }: { enabled: boolean; label: string; note?: string; children: ReactElement }) {
  const [open, setOpen] = useState(false);
  // Opening the sidebar while a tip shows must not leave it armed for the next collapse
  if (!enabled && open) setOpen(false);
  return (
    <Tooltip.Root open={enabled && open} onOpenChange={(next) => setOpen(next && enabled)}>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="ui-as-tip" side="right" sideOffset={14} collisionPadding={8}>
          {label}
          {note && <span className="ui-as-tip__note">{note}</span>}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

type ShellRowProps = {
  entry: ShellEntry;
  nested?: boolean;
  current: boolean;
  lit: boolean;
  layoutId: string;
  rail: boolean;
  reduce: boolean;
  expanded?: boolean;
  turned?: boolean;
  controls?: string;
  onClick: () => void;
  onLinkActivate?: () => void;
};

/** One sidebar row: icon, label, count (a dot in the rail), a chevron for groups, and the highlight when it is lit */
const stateText = { done: "done", active: "in progress", locked: "locked", revisit: "Sensei suggests revisiting" } as const;

function ShellRow({ entry, nested, current, lit, layoutId, rail, reduce, expanded, turned, controls, onClick, onLinkActivate }: ShellRowProps) {
  const locked = Boolean(entry.disabled) || (entry.state === "locked" && !entry.preview);
  const link = Boolean(entry.href && !locked && !entry.preview && !entry.children);
  const Control = link ? NavigationLink : "button";
  const row = (
    <RailTip enabled={rail || !!entry.note} label={rail ? entry.label : entry.note ?? entry.label} note={rail ? (entry.note ?? (entry.count ? String(entry.count) : undefined)) : undefined}>
      <Control
        type={link ? undefined : "button"}
        href={link ? entry.href : undefined}
        className={`ui-as-side__item rounded-lg ${entry.lines === 2 ? "h-auto! min-h-8 items-start! py-2!" : ""}`}
        style={{ ...(entry.actions && { paddingRight: 44 }), ...(entry.palette && {
          backgroundColor: entry.palette.color, color: entry.palette.foreground,
          "--ink-strong": entry.palette.foreground, "--muted": entry.palette.foreground,
        }) } as CSSProperties}
        data-nested={nested || undefined}
        data-lit={lit || undefined}
        data-state={entry.state}
        aria-current={current ? "page" : undefined}
        aria-label={entry.status ? entry.label : undefined}
        aria-description={entry.status ? entry.note : undefined}
        aria-expanded={expanded}
        aria-controls={controls}
        aria-disabled={locked || undefined}
        disabled={!link && entry.disabled || undefined}
        {...(link ? { onNavigate: onClick } : {})}
        onClick={locked ? undefined : event => { if (link) { if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) onLinkActivate?.(); } else onClick(); }}
      >
        {lit && !entry.palette && <motion.span layoutId={layoutId} className="ui-as-side__lit rounded-[inherit]" transition={reduce ? { duration: 0 } : spring.moderate} />}
        {entry.marker ? <span className="ui-as-side__marker" aria-hidden="true">{entry.marker}</span> : entry.icon ? <Icon icon={entry.icon} size={16} /> : null}
        <span className={entry.lines === 2 ? "ui-as-side__text line-clamp-2 whitespace-normal! leading-4" : "ui-as-side__text"}>{entry.label}</span>
        {entry.count !== undefined && (
          <>
            <span className="ui-as-side__count">{entry.count}</span>
            <span className="ui-as-side__dot" aria-hidden="true" />
          </>
        )}
        {turned !== undefined && (
          <span className="ui-as-side__chevron" data-turned={turned || undefined} aria-hidden="true">
            <Icon icon={ArrowRight01Icon} size={14} />
          </span>
        )}
        {entry.status}
        {entry.state && (
          <span className={entry.lines === 2 ? "ui-as-side__state h-4 self-start" : "ui-as-side__state"} data-state={entry.state}>
            {entry.state === "revisit" ? <span className="text-(--text)"><Icon icon={RevisitIcon} size={15} /></span> :
              entry.state === "done" ? <Icon icon={DoneIcon} size={14} /> : entry.state === "locked" ? <Icon icon={LockedIcon} size={14} /> : <i />}
            <span className="sr-only">({stateText[entry.state]}{entry.note ? ` – ${entry.note}` : ""})</span>
          </span>
        )}
      </Control>
    </RailTip>
  );
  return entry.actions ? <div className="ui-as-side__row">{row}<span className="ui-as-side__row-actions">{entry.actions}</span></div> : row;
}

type ShellLayout = "wide" | "narrow" | "drawer";
function shellLayout(layout: ShellLayout, event: "wide" | "narrow" | "open" | "close" | "toggle"): ShellLayout {
  if (event === "wide") return "wide";
  if (layout === "wide") return event === "narrow" ? "narrow" : layout;
  if (event === "open" || (event === "toggle" && layout === "narrow")) return "drawer";
  return event === "close" || event === "toggle" ? "narrow" : layout;
}

const ShellNarrow = createContext(false);
const DismissSidebar = createContext<() => void>(() => {});
/** Custom navigation such as a file tree can dismiss the narrow drawer on selection. */
export const useDismissSidebar = () => useContext(DismissSidebar);
/** Whether the shell is in its narrow layout (tablet, phone) – for content that moves between the panel and a drawer */
export const useShellNarrow = () => useContext(ShellNarrow);

export function AppShell({
  children,
  scrollMain = true,
  active,
  onNavigate,
  navigationTransition = true,
  workspace = "Acme",
  user = { name: "Alex Morgan" },
  nav = defaultNav,
  projects = defaultProjects,
  groups,
  setup = defaultSetup,
  setupPinned = false,
  sidebar,
  showFooter = true,
  showOnboarding = true,
  showUser = true,
  onProfile, onSettings, onLogin, onLogout, loadAccountPage,
  navigationKey: namedMenu,
  brand,
  sidebarWidth = "220px",
  collapsed: collapsedProp,
  onCollapsedChange,
  onSearch,
  navigation,
  expandedGroups, onExpandedGroupsChange,
  showNews = true,
  aside,
  asideColumns = "minmax(0, 1fr) minmax(20rem, 26rem)",
  initialPaneSizes,
  asideCovered = false,
  asideHidden = false,
  asideOpen = false,
  onAsideOpenChange,
  drawer: endDrawer,
  drawerOpen: endDrawerOpen = false,
  onDrawerOpenChange,
  className,
}: AppShellProps) {
  const navigationKey = namedMenu ?? "menu";
  const [news, setNews] = useState(2);
  const [ownCollapsed, setOwnCollapsed] = useState(false);
  const collapsed = collapsedProp ?? ownCollapsed;
  const collapsedNow = useRef(collapsed);
  collapsedNow.current = collapsed;
  const setCollapsed = (next: boolean | ((value: boolean) => boolean)) => {
    const value = typeof next === "function" ? next(collapsedNow.current) : next;
    collapsedNow.current = value;
    setOwnCollapsed(value);
    onCollapsedChange?.(value);
  };
  // Narrow (tablet, phone): the sidebar waits off screen and slides in as a drawer over the main area
  const root = useRef<HTMLDivElement>(null);
  const [layout, sendLayout] = useReducer(shellLayout, "wide");
  const narrow = layout !== "wide";
  const drawer = layout === "drawer";
  const [initialLayout, setInitialLayout] = useState<number[] | undefined>(() => initialPaneSizes ? [0, ...initialPaneSizes] : undefined);
  const [account, setAccount] = useState<{ Page: typeof import("./settings-billing").SettingsContent; tab: import("./settings-billing").SettingsTab }>();
  const accountOpen = Boolean(account);
  const settingsRequest = useRef(0);
  const rightSettings = asideCovered && !accountOpen;
  const endOpen = Boolean(endDrawer) && endDrawerOpen && !accountOpen;
  const closeAccount = () => fadeViewTransition(() => setAccount(undefined));
  const openAccount = async (tab: import("./settings-billing").SettingsTab = "Theme") => {
    const request = ++settingsRequest.current;
    const AccountContent = loadAccountPage ? await loadAccountPage() : (await import("./settings-billing")).SettingsContent;
    if (request !== settingsRequest.current) return;
    fadeViewTransition(() => {
      sendLayout("close");
      onAsideOpenChange?.(false);
      setAccount({ Page: AccountContent, tab });
      requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(".ui-as-account-page h1")?.focus({ preventScroll: true }));
    });
  };
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    // Same width as the @container ui-as (max-width: 900px) rules below – measured in layout pixels, so a scaled preview stays wide
    const measure = () => {
      sendLayout(el.offsetWidth <= NARROW ? "narrow" : "wide");
      const columns = getComputedStyle(el).gridTemplateColumns.split(" ").map(parseFloat);
      setInitialLayout(current => current ?? columns);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Wide, collapsing leaves the icon rail; narrow, the sidebar is a drawer that is either open or away
  const rail = collapsed && !narrow;
  const sideHidden = narrow ? !drawer : false;
  const reduce = !!useReducedMotion();
  const baseId = useId();
  const actives = Array.isArray(active) ? active : active ? [active] : [];
  // Old screens pass nav, groups and projects; they render as sections like any other
  const sections: ShellSection[] = navigation ?? [
    { id: "main", items: nav.map((item) => ({ id: item.label, label: item.label, icon: item.icon, count: item.count })) },
    ...(sidebar ? [] : groups
      ? groups.map((group) => ({ id: group.label, heading: group.label, empty: group.empty, items: group.items.map((item) => ({ id: item.label, label: item.label, icon: item.icon, count: item.count })) }))
      : [{ id: "projects", heading: "Projects", items: projects.map((name) => ({ id: name, label: name, icon: FolderOpenIcon })) }]),
  ];
  // Groups holding the current row start open
  const holdsActive = (entry: ShellEntry): boolean => actives.includes(entry.id) || Boolean(entry.children?.some(holdsActive));
  const [ownGroups, setOwnGroups] = useState<Record<string, boolean>>(() => {
    const groups: Record<string, boolean> = {};
    const visit = (entry: ShellEntry) => {
      if ((entry.children || entry.preview) && holdsActive(entry)) groups[entry.id] = true;
      entry.children?.forEach(visit);
    };
    sections.forEach(section => section.items.forEach(visit));
    return groups;
  });
  const openGroups = expandedGroups ?? ownGroups;
  const setOpenGroups = (update: Record<string, boolean> | ((current: Record<string, boolean>) => Record<string, boolean>)) => {
    const next = typeof update === "function" ? update(openGroups) : update;
    setOwnGroups(next);
    onExpandedGroupsChange?.(next);
  };
  const previewIds = sections.flatMap(section => section.items).filter(entry => entry.preview).map(entry => entry.id);
  const previewKey = JSON.stringify(previewIds);
  const selectedPreview = previewIds.find(id => actives.includes(id));
  useEffect(() => {
    setOpenGroups(current => previewIds.some(id => !!current[id] !== (id === selectedPreview))
      ? { ...current, ...Object.fromEntries(previewIds.map(id => [id, id === selectedPreview])) } : current);
  }, [previewKey, selectedPreview]);
  const previewSiblings = (id: string) => previewIds.includes(id) ? Object.fromEntries(previewIds.map(key => [key, false])) : {};
  const toggleGroup = (id: string) => {
    // The rail has no room to open a group, so the sidebar widens to show it
    if (rail) {
      paneViewTransition(() => {
        setCollapsed(false);
        setOpenGroups((current) => ({ ...current, ...previewSiblings(id), [id]: true }));
      });
      return;
    }
    setOpenGroups((current) => ({ ...current, ...previewSiblings(id), [id]: !current[id] }));
  };
  // [ folds the sidebar to the rail and back – outside text fields, like the rail's own button
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "[" || event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.closest(".monaco-editor"))) return;
      event.preventDefault();
      paneViewTransition(() => {
        if (narrow) sendLayout("toggle");
        else setCollapsed((value) => !value);
      });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [narrow]);
  const go = (label: string) => {
    settingsRequest.current += 1;
    const navigate = () => {
      sendLayout("close");
      setAccount(undefined);
      onNavigate?.(label);
    };
    if (navigationTransition) fadeViewTransition(navigate); else navigate();
  };
  // closed → open → closing → closed: while closing the guide stays, fades and the card shrinks, then the summary returns
  const [guide, setGuide] = useState<"closed" | "open" | "closing">("closed");
  const guideOpen = guide === "open";
  const setGuideOpen = (open: boolean) => {
    if (open) return setGuide("open");
    setGuide((g) => (g === "open" ? "closing" : g));
  };
  useEffect(() => {
    if (guide !== "closing") return;
    const t = window.setTimeout(() => setGuide("closed"), 420);
    return () => window.clearTimeout(t);
  }, [guide]);
  const guideInner = useRef<HTMLDivElement>(null);
  const [guideHeight, setGuideHeight] = useState(0);
  const [closedHeight, setClosedHeight] = useState(0);
  // Read the content's height right when the state changes (not a frame later), so no step ever uses an old height;
  // the closed card's height is kept for the slot and for shrinking back
  useLayoutEffect(() => {
    const el = guideInner.current;
    if (!el) return;
    setGuideHeight(el.offsetHeight);
    if (guide === "closed") setClosedHeight(el.offsetHeight);
  }, [guide]);

  // The card's height follows its content, so opening, closing and folding groups all glide
  useLayoutEffect(() => {
    const el = guideInner.current;
    if (!el) return;
    const measure = () => setGuideHeight(el.offsetHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!guideOpen || setupPinned) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setGuideOpen(false);
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [guideOpen, setupPinned]);
  // Escape closes the drawer – unless the setup guide is open, then it closes the guide first
  useEffect(() => {
    if (!drawer || guide !== "closed") return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && paneViewTransition(() => sendLayout("close"));
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [drawer, guide]);
  const [done, setDone] = useState(() => setup.flatMap((g) => g.tasks.filter((t) => t.done).map((t) => t.id)));
  // Tasks the app marks done later (onboarding finished, a course installed) join the ones ticked here
  const setupDone = setup.flatMap((g) => g.tasks.filter((t) => t.done).map((t) => t.id)).join(",");
  useEffect(() => {
    if (setupDone) setDone((current) => [...new Set([...current, ...setupDone.split(",")])]);
  }, [setupDone]);
  const total = setup.reduce((n, g) => n + g.tasks.length, 0);
  const pct = total ? Math.round((done.length / total) * 100) : 0;
  // Getting started's summary, folded
  const guideSummary = <>
    <span className="ui-as-steps__title">
      Getting started
      <Icon icon={ArrowRight01Icon} size={13} />
    </span>
    <span className="ui-as-steps__sub">
      {pct}% done · <span className="ui-as-steps__cheer">{cheer(pct)}</span>
    </span>
    <span className="ui-as-steps__bar">
      <i style={{ width: `${Math.max(pct, 4)}%` }} />
    </span>
  </>;

  const sidebarPane = <div className="ui-as-side" inert={sideHidden}>
        <header className="ui-as-side__head">
          <span className="ui-as-side__brand" data-logo={brand && !rail ? "" : undefined}>{brand ?? <Dropdown
            title="Workspaces"
            items={[
              { label: workspace, description: "Pro · 8 members", checked: true },
              { label: "Personal", description: "Free", checked: false },
              { label: "Create workspace", icon: PlusSignIcon },
            ]}
            trigger={({ open, toggle }) => (
              <button className="ui-as-side__workspace" type="button" aria-expanded={open} onClick={toggle}>
                <span className="ui-as-side__logo">{workspace[0]}</span>
                {workspace}
                <Icon icon={ArrowDown01Icon} size={13} />
              </button>
            )}
          />}</span>
          <span className="ui-as-side__tools">
            <button className="ui-as-icon-btn ui-as-side__search" type="button" aria-label="Search" aria-keyshortcuts="Alt+K" tabIndex={rail ? -1 : 0}
              onClick={onSearch && (() => { sendLayout("close"); onSearch(); })}>
              <Icon icon={Search01Icon} size={16} />
            </button>
            <button
              className="ui-as-icon-btn ui-as-side__toggle"
              type="button"
              aria-label={narrow ? "Close sidebar" : rail ? "Expand sidebar" : "Collapse sidebar"}
              aria-expanded={narrow ? undefined : !rail}
              aria-keyshortcuts="["
              onClick={() => paneViewTransition(() => (narrow ? sendLayout("close") : setCollapsed((value) => !value)))}
            >
              <Icon icon={SidebarLeftIcon} size={16} />
            </button>
          </span>
        </header>

        <LayoutGroup id={baseId}>
        <ScrollArea className="ui-as-side__scroll" viewportClassName="ui-as-side__nav scroll-fade" viewportProps={{ role: "navigation", "aria-label": "Main menu" }}>
          {/* Page changes use the native fade; individual rows keep their own selection feedback. */}
          <div key={navigationKey} className="ui-as-side__menu" style={namedMenu ? { "--ui-as-menu-name": `ui-menu-${namedMenu.replace(/[^\w-]/g, "-")}` } as CSSProperties : undefined}>
          {sections.map((section, index) => {
            const headingId = `${baseId}-${section.id}`;
            const layoutId = `${baseId}-${section.layout ?? "nav"}-lit`;
            const shared = { layoutId, rail, reduce, onLinkActivate: () => { sendLayout("close"); setAccount(undefined); } };
            const renderEntry = (entry: ShellEntry, nested = false): ReactNode => {
              const on = actives.includes(entry.id);
              if (!entry.children && !entry.preview) return <ShellRow key={entry.id} entry={entry} nested={nested} current={on} lit={on} onClick={() => go(entry.id)} {...shared} />;
              const listId = `${baseId}-${entry.id}-list`;
              const shown = !!openGroups[entry.id] && !rail;
              return <div key={entry.id} className="ui-as-side__branch">
                <ShellRow entry={entry} nested={nested} current={!!entry.preview && on} lit={entry.preview ? on : holdsActive(entry) && !shown}
                  expanded={shown} turned={!!openGroups[entry.id]} controls={listId} onClick={() => toggleGroup(entry.id)} {...shared} />
                <div id={listId} className="ui-as-side__children" data-open={shown || undefined} inert={!shown}><div>
                  {entry.preview && <div className="px-3 py-2 text-xs leading-relaxed text-[var(--muted)]">{entry.preview}</div>}
                  {entry.children?.map(child => renderEntry(child, true))}
                </div></div>
              </div>;
            };
            return (
              <div key={`${section.id}:${section.transitionKey ?? ""}`} className={section.transitionKey ? "ui-as-side__group [:root:active-view-transition-type(ui-navigation)_&]:[view-transition-name:var(--ui-section-name)] [view-transition-class:ui-left_ui-menu]" : "ui-as-side__group"}
                style={section.transitionKey ? { "--ui-section-name": `ui-section-${section.transitionKey.replace(/[^\w-]/g, "-")}` } as CSSProperties : undefined}
                role={section.heading ? "group" : undefined} aria-labelledby={section.heading ? headingId : undefined}>
                {section.before && <div className="ui-as-side__before" hidden={rail}>{section.before}</div>}
                {section.heading && (
                  <span className="ui-as-side__label">
                    <span id={headingId} className="ui-as-side__label-text">{section.heading}</span>
                    {section.actions && <span className="ui-as-side__heading-actions">{section.actions}</span>}
                  </span>
                )}
                {section.items.length === 0 && section.empty && <span className="ui-as-side__empty">{section.empty}</span>}
                <AnimatePresence initial={false}>
                  {section.items.map(entry => entry.palette && !reduce
                    ? <motion.div key={entry.id} className="overflow-hidden"
                        initial={{ height: 0, opacity: 0, y: -4 }} animate={{ height: "auto", opacity: 1, y: 0 }}
                        exit={{ height: 0, opacity: 0, y: -4 }} transition={spring.moderate}>
                        {renderEntry(entry)}
                      </motion.div>
                    : renderEntry(entry))}
                </AnimatePresence>
                {/* A screen's own sidebar content follows the main menu; the rail has no room for it */}
                {index === 0 && sidebar && !navigation && <div className="ui-as-side__custom" hidden={rail}>{sidebar}</div>}
              </div>
            );
          })}
          </div>
        </ScrollArea>
        </LayoutGroup>

        {showFooter && <div className="ui-as-side__foot">
          {showOnboarding && showNews && news > 0 && (
            <div className="ui-as-news" data-count={news}>
              <div className="ui-as-news__card ui-as-news__card--back" aria-hidden="true">
                <span className="ui-as-news__kicker">New in {workspace}</span>
                <Icon icon={Cancel01Icon} size={13} />
              </div>
              <div className="ui-as-news__card">
                <div className="ui-as-news__top">
                  <span className="ui-as-news__kicker">New in {workspace}</span>
                  <button type="button" className="ui-as-news__close" aria-label="Dismiss" onClick={() => setNews((n) => n - 1)}>
                    <Icon icon={Cancel01Icon} size={13} />
                  </button>
                </div>
                <b className="ui-as-news__title">{news > 1 ? "Shared folders" : "Scheduled chats"}</b>
                <button type="button" className="ui-as-news__more">
                  Full changelog
                  <Icon icon={ArrowRight01Icon} size={13} />
                </button>
              </div>
            </div>
          )}

          {/* The card itself grows upward into the full setup guide – one block that morphs, no second panel */}
          {/* The slot keeps the closed card's height in the sidebar; the open card grows over the cards above it */}
          {/* Pinned, the full guide sits in the sidebar's flow, open, following the tasks as they're done */}
          {showOnboarding && setupPinned && (
            <div className="ui-as-guide ui-as-guide--pinned" data-open>
              <div className="ui-as-guide__inner">
                <SetupGuide pinned title="Getting started" groups={setup.map((g) => ({ ...g, tasks: g.tasks.map((t) => ({ ...t, done: done.includes(t.id) })) }))} onChange={setDone} />
              </div>
            </div>
          )}
          {showOnboarding && !setupPinned && <div className="ui-as-guide-slot" style={closedHeight ? { height: closedHeight } : undefined}>
          <div
            className="ui-as-guide"
            data-open={guide !== "closed" || undefined}
            data-state={guide}
            style={{ height: (guide === "open" ? guideHeight : closedHeight) || undefined }}
          >
            <div ref={guideInner} className="ui-as-guide__inner">
              {guide !== "closed" ? (
                <div className="ui-as-guide__content" key="guide">
                  <SetupGuide
                    title="Getting started"
                    groups={setup.map((g) => ({ ...g, tasks: g.tasks.map((t) => ({ ...t, done: done.includes(t.id) })) }))}
                    onChange={setDone}
                    onClose={() => setGuideOpen(false)}
                  />
                </div>
              ) : (
                <button type="button" className="ui-as-steps ui-as-guide__content" key="summary" aria-expanded={false} onClick={() => setGuideOpen(true)}>
                  {guideSummary}
                </button>
              )}
            </div>
          </div>
          </div>}

          {showUser && <Dropdown
            side="top"
            className="ui-as-user-menu"
            // The person first – their face, name and email (or the workspace) – then the menu
            header={<div className="ui-as-menu__profile">
              <Avatar name={user.name} src={user.avatar} size="lg" status="online" />
              <span className="ui-as-menu__who"><b>{user.name}</b><small>{user.email ?? workspace}</small></span>
            </div>}
            items={[
              { label: "Profile", icon: UserIcon, onSelect: onProfile ?? (() => { void openAccount("Profile"); }) },
              { label: "Settings", icon: SettingsFillIcon, onSelect: onSettings ?? (() => { void openAccount(); }) },
              // What changed lately – reported to onNavigate as "changelog"
              { label: "Changelog", icon: Megaphone01Icon, onSelect: () => go("changelog") },
              { label: "Help & feedback", icon: HelpCircleIcon },
            ]}
            // Light or dark, right above logging in or out (each only when the host has it); choosing keeps the menu open
            footer={(close) => <>
              <ThemeRow />
              {(onLogin || onLogout) && <MenuList items={[...(onLogin ? [{ label: "Log in", icon: UserIcon, onSelect: onLogin }] : []),
                ...(onLogout ? [{ label: "Log out", icon: Logout01Icon, danger: true, onSelect: onLogout }] : [])]} onPick={close} />}
            </>}
            trigger={({ open, toggle }) => (
              <RailTip enabled={rail} label={user.name}>
                <button type="button" className="ui-as-user" aria-label={user.name} aria-expanded={open} onClick={toggle}>
                  <Avatar name={user.name} src={user.avatar} size="md" status="online" />
                  <span className="ui-as-user__name">{user.name}</span>
                  <Icon icon={ArrowDown01Icon} size={13} />
                </button>
              </RailTip>
            )}
          />}
        </div>}
      </div>;
  const mainPane = <main className="ui-as-main" inert={!accountOpen && Boolean(aside) && narrow && asideOpen}>
    <div className={scrollMain ? "ui-as-main__scroll scroll-fade" : "ui-as-main__scroll overflow-clip!"} inert={accountOpen} aria-hidden={accountOpen || undefined}>
      <ShellNarrow.Provider value={narrow}>{children}</ShellNarrow.Provider>
    </div>
    {account && <div className="ui-as-main__scroll ui-as-account-page scroll-fade"><account.Page key={account.tab} defaultTab={account.tab} workspace={workspace} userName={user.name} onClose={closeAccount} /></div>}
  </main>;

  return (
    <Tooltip.Provider delayDuration={250} skipDelayDuration={300}>
    <div
      ref={root}
      className={["ui-as", "ui-as-app", className].filter(Boolean).join(" ")}
      style={{ "--ui-as-sidebar-width": sidebarWidth, "--ui-as-aside-columns": asideColumns } as CSSProperties}
      data-aside={aside ? "" : undefined}
      // Narrow, settings use the existing end drawer; desktop settings share the conversation pane.
      data-aside-covered={aside && rightSettings && !narrow ? "" : undefined}
      data-aside-hidden={aside && (asideHidden || accountOpen) && !rightSettings && !narrow ? "" : undefined}
      data-aside-open={aside && narrow && asideOpen ? "" : undefined}
      data-narrow={narrow || undefined}
      data-collapsed={rail || undefined}
      data-drawer={drawer || undefined}
      data-end-drawer={(narrow && endOpen) || undefined}
    >
      {/* With the sidebar hidden, the same icon sits in the top left corner of the main area to bring it back */}
      <button
        className="ui-as-icon-btn ui-as-side-open"
        type="button"
        aria-label="Open sidebar"
        tabIndex={sideHidden ? 0 : -1}
        onClick={() => paneViewTransition(() => (narrow ? sendLayout("open") : setCollapsed(false)))}
      >
        <Icon icon={SidebarLeftIcon} size={16} />
      </button>
      {/* Narrow only: dims the main area behind the open drawer; a tap closes it */}
      <div className="ui-as-scrim" aria-hidden="true" onClick={() => paneViewTransition(() => { sendLayout("close"); onDrawerOpenChange?.(false); })} />
      {initialLayout && <div className="ui-as-panels">
        <div className="ui-as-sidebar-pane">
          <DismissSidebar.Provider value={() => sendLayout("close")}>{sidebarPane}</DismissSidebar.Provider>
        </div>
        <div className="ui-as-workspace-pane">
          <ResizablePanels label="Editor and conversation" className="ui-as-workspace-panels">
            <ResizablePanel id={`${baseId}-editor`} label="Editor" defaultSize={initialLayout[1]} minSize={320} className="ui-as-pane ui-as-editor-pane">
              {mainPane}
            </ResizablePanel>
            {aside && <ResizablePanel id={`${baseId}-conversation`} label="Conversation" defaultSize={initialLayout[2]} minSize={352} className="ui-as-pane ui-as-conversation-pane">
              <div className="ui-as-aside" inert={narrow ? !asideOpen : (asideHidden || accountOpen) && !rightSettings}>
                <aside aria-label="Conversation" className="ui-as-conversation-content" hidden={rightSettings && !narrow}>{aside}</aside>
                {rightSettings && !narrow && endDrawer}
              </div>
            </ResizablePanel>}
          </ResizablePanels>
        </div>
      </div>}
      {narrow && endDrawer && <div className="ui-as-end" inert={!endOpen}>{endDrawer}</div>}
      {/* Narrow only: over the panel the aside pushed aside, clear – a tap brings it back */}
      {aside && <div className="ui-as-aside-scrim" aria-hidden="true" onClick={() => onAsideOpenChange?.(false)} />}
      {/* Over everything, clicks passing through: light from the stage, e.g. a video's ambient glow. The video keeps
          a hole in it and stays on top; the sidebar, window, settings and conversation lie under it */}
      <div className="ui-as-light" data-glow-layer="" aria-hidden="true" />
    </div>
    </Tooltip.Provider>
  );
}

/* ---------- Shared parts ---------- */


/** Value that works controlled (value + onChange) or on its own (defaultValue) */
function useControlled<T>(value: T | undefined, fallback: T, onChange?: (v: T) => void): [T, (v: T) => void] {
  const [inner, setInner] = useState(fallback);
  return [value ?? inner, (v: T) => (setInner(v), onChange?.(v))];
}

/** Segmented tabs: a soft gray pill slides to the active tab */
export function Tabs({
  items,
  value,
  defaultValue,
  onChange,
}: {
  items: string[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
}) {
  const [current, setCurrent] = useControlled(value, defaultValue ?? items[0], onChange);
  const list = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null);

  // The pill follows the active tab; measured from the layout, so it is right at any size
  useLayoutEffect(() => {
    const tab = list.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (tab) setPill({ x: tab.offsetLeft, w: tab.offsetWidth });
  }, [current, items.join("|")]);

  return (
    <div ref={list} className="ui-as-tabs scroll-fade-x" role="tablist">
      {pill && <span className="ui-as-tabs__pill" style={{ transform: `translateX(${pill.x}px)`, width: pill.w }} aria-hidden="true" />}
      {items.map((item) => (
        <button key={item} type="button" role="tab" aria-selected={current === item} className="ui-as-tabs__tab" onClick={() => setCurrent(item)}>
          {item}
        </button>
      ))}
    </div>
  );
}

export function IconButton({ icon, label, onClick, pressed }: { icon: IconGlyph; label: string; onClick?: () => void; pressed?: boolean }) {
  return (
    <button type="button" className="ui-as-tool" aria-label={label} title={label} aria-pressed={pressed} onClick={onClick}>
      <Icon icon={icon} size={15} />
    </button>
  );
}

export type SortDir = "asc" | "desc";

/** Flips between A–Z and Z–A; the icon turns with it */
export function SortButton({ value, onChange }: { value?: SortDir; onChange?: (dir: SortDir) => void }) {
  const [dir, setDir] = useControlled<SortDir>(value, "asc", onChange);
  return (
    <button
      type="button"
      className="ui-as-tool ui-as-sort"
      data-dir={dir}
      aria-label={dir === "asc" ? "Sorted A to Z – sort Z to A" : "Sorted Z to A – sort A to Z"}
      title={dir === "asc" ? "A–Z" : "Z–A"}
      onClick={() => setDir(dir === "asc" ? "desc" : "asc")}
    >
      <Icon icon={ArrowUpDownIcon} size={15} />
    </button>
  );
}

export type ViewMode = "grid" | "list";

export function ViewToggle({ value, onChange }: { value?: ViewMode; onChange?: (view: ViewMode) => void }) {
  const [view, setView] = useControlled<ViewMode>(value, "grid", onChange);
  return (
    <div className="ui-as-view" role="radiogroup" aria-label="View" data-view={view}>
      <span className="ui-as-view__pill" aria-hidden="true" />
      {(
        [
          ["grid", GridViewIcon, "Grid"],
          ["list", LeftToRightListBulletIcon, "List"],
        ] as const
      ).map(([id, icon, label]) => (
        <button key={id} type="button" role="radio" aria-checked={view === id} aria-label={label} className="ui-as-view__btn" onClick={() => setView(id)}>
          <Icon icon={icon} size={15} />
        </button>
      ))}
    </div>
  );
}

export function SearchField({
  placeholder,
  width = 175,
  value,
  onChange,
}: {
  placeholder: string;
  width?: number;
  value?: string;
  onChange?: (value: string) => void;
}) {
  const [text, setText] = useControlled(value, "", onChange);
  return (
    <label className="ui-as-search" style={{ width }}>
      <Icon icon={Search01Icon} size={15} />
      <input type="search" placeholder={placeholder} aria-label={placeholder} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setText("")} />
      {text && (
        <button type="button" className="ui-as-search__clear" aria-label="Clear search" onClick={() => setText("")}>
          <Icon icon={Cancel01Icon} size={12} />
        </button>
      )}
    </label>
  );
}

/** The nearest ancestor that cuts off what sticks out (a scroll area), or the screen itself */
function clipBox(el: HTMLElement) {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (/(auto|scroll|hidden|clip)/.test(style.overflow + style.overflowY + style.overflowX) || node.classList.contains("ui-as")) return node.getBoundingClientRect();
  }
  return new DOMRect(0, 0, window.innerWidth, window.innerHeight);
}

/**
 * Small floating panel attached to its trigger. Opens on the preferred side and flips to the other side
 * (or edge) when it would stick out of the screen or its scroll area – it is always fully reachable.
 * Closes on a click outside or Escape; fades and scales in from the side it is attached to.
 */
export function Popover({
  open,
  onClose,
  children,
  align = "start",
  side = "bottom",
  className,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  align?: "start" | "end";
  side?: "bottom" | "top" | "right";
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState({ side, align });

  // Measure before paint: flip up when there is no room below, flip sideways at the right or left edge
  useLayoutEffect(() => {
    const el = ref.current;
    if (!open || !el) return;
    const position = () => {
      let next = { side, align };
      el.style.removeProperty("--ui-as-menu-max-height");
      el.dataset.side = side;
      el.dataset.align = align;
      const box = clipBox(el);
      const r = el.getBoundingClientRect();
      const anchor = el.parentElement;
      const anchorBox = anchor?.getBoundingClientRect() ?? r;
      const above = Math.max(0, anchorBox.top - box.top - 6);
      const below = Math.max(0, box.bottom - anchorBox.bottom - 6);
      if (side === "bottom" && r.height > below && above > below) next = { ...next, side: "top" };
      if (side === "top" && r.height > above && below > above) next = { ...next, side: "bottom" };
      const room = next.side === "top" ? above : next.side === "bottom" ? below : Math.max(0, anchorBox.bottom - box.top - 6);
      // Anchor scale excludes the popover's entrance animation, so its final size still fits.
      const verticalScale = (anchor?.offsetHeight ? anchorBox.height / anchor.offsetHeight : 1) * (parseFloat(getComputedStyle(el).zoom) || 1);
      el.style.setProperty("--ui-as-menu-max-height", `${room / (verticalScale || 1)}px`);
      if (align === "start" && r.right > box.right - 6) next = { ...next, align: "end" };
      if (align === "end" && r.left < box.left + 6) next = { ...next, align: "start" };
      // Still sticking out on a narrow screen (neither edge fits): slide it sideways until it is inside
      el.dataset.side = next.side;
      el.dataset.align = next.align;
      el.style.translate = "";
      const r2 = el.getBoundingClientRect();
      const scale = r2.width / el.offsetWidth || 1;
      let dx = 0;
      if (r2.right > box.right - 6) dx = box.right - 6 - r2.right;
      if (r2.left + dx < box.left + 6) dx = box.left + 6 - r2.left;
      if (dx) el.style.translate = `${dx / scale}px 0`;
      setPlace(current => current.side === next.side && current.align === next.align ? current : next);
    };
    position();
    window.addEventListener("resize", position);
    return () => window.removeEventListener("resize", position);
  }, [open, side, align]);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const anchor = ref.current?.parentElement;
      if (anchor && !anchor.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div ref={ref} className={["ui-as-popover absolute z-30 top-[calc(100%+6px)] left-0 origin-top-left animate-in fade-in-0 zoom-in-95 duration-(--motion-moderate) ease-(--ease-moderate) data-[align=end]:right-0 data-[align=end]:left-auto data-[align=end]:origin-top-right data-[side=top]:top-auto data-[side=top]:bottom-[calc(100%+6px)] data-[side=top]:origin-bottom-left data-[side=right]:top-auto data-[side=right]:bottom-0 data-[side=right]:left-[calc(100%+12px)] data-[side=right]:origin-bottom-left", className].filter(Boolean).join(" ")} data-align={place.align} data-side={place.side} role="dialog">
      {children}
    </div>
  );
}

export type MenuItem = {
  label: string;
  /** Second line in a lighter color */
  description?: string;
  icon?: IconGlyph;
  /** Shows a check – for choices like a model or a period */
  checked?: boolean;
  /** Red text, e.g. Delete */
  danger?: boolean;
  onSelect?: () => void;
};

/** List of actions or choices inside a popover */
export function MenuList({ items, onPick }: { items: MenuItem[]; onPick: () => void }) {
  return (
    <div role="menu" className="ui-as-menu__list grid min-h-0 gap-px overflow-y-auto overscroll-contain" onKeyDown={event => {
      const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"], [role="menuitemradio"]'));
      const index = items.indexOf(document.activeElement as HTMLButtonElement);
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onPick(); return; }
      const next = event.key === "ArrowDown" ? (index + 1) % items.length : event.key === "ArrowUp" ? (index - 1 + items.length) % items.length : event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : -1;
      if (next >= 0) { event.preventDefault(); items[next]?.focus(); }
      else if (event.key.length === 1 && event.key !== " " && !event.metaKey && !event.ctrlKey && !event.altKey) {
        const match = [...items.slice(index + 1), ...items.slice(0, index + 1)].find(item => item.textContent?.trim().toLowerCase().startsWith(event.key.toLowerCase()));
        if (match) { event.preventDefault(); match.focus(); }
      }
    }}>
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          role={item.checked === undefined ? "menuitem" : "menuitemradio"}
          aria-checked={item.checked}
          className="ui-as-menu__item flex min-h-8 w-full items-center gap-[9px] rounded-[calc(8px*var(--squircle-factor,1))] px-2.5 text-left text-[length:var(--fs-body)] whitespace-nowrap text-(--text) transition-colors duration-(--motion-fast) ease-(--ease-fast) hover:bg-(--hover) hover:text-(--ink) focus-visible:bg-(--hover) focus-visible:text-(--ink) aria-checked:font-[550] aria-checked:text-(--ink) aria-checked:[font-variation-settings:'opsz'_18] data-[danger]:text-red-600 data-[rich]:min-h-11 data-[rich]:py-1.5 [&>svg]:flex-none [&>svg]:text-(--muted) [&>svg:last-child:not(:first-child)]:ml-auto [&>svg:last-child:not(:first-child)]:text-(--ink) data-[danger]:[&>svg]:text-red-600"
          data-danger={item.danger || undefined}
          data-rich={item.description ? true : undefined}
          onClick={() => {
            item.onSelect?.();
            onPick();
          }}
        >
          {item.icon && <Icon icon={item.icon} size={15} />}
          <span className="ui-as-menu__label grid min-w-0 flex-1 gap-px [&_small]:text-[length:var(--fs-caption)] [&_small]:leading-4 [&_small]:font-normal [&_small]:text-(--faint)">
            {item.label}
            {item.description && <small>{item.description}</small>}
          </span>
          {item.checked && <Icon icon={Tick02Icon} size={14} />}
        </button>
      ))}
    </div>
  );
}

/** Any trigger with a menu: the trigger gets the open state and a toggle */
export function Dropdown({
  trigger,
  items,
  align = "start",
  side = "bottom",
  title,
  header,
  footer,
  className,
}: {
  trigger: (props: { open: boolean; toggle: () => void }) => ReactNode;
  items: MenuItem[];
  align?: "start" | "end";
  side?: "bottom" | "top";
  /** Small heading above the items */
  title?: string;
  /** Above the items, e.g. who's signed in; a rule below it */
  header?: ReactNode;
  /** Below the items, after a rule – it gets the menu's close */
  footer?: (close: () => void) => ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLSpanElement>(null);
  const pick = () => {
    setOpen(false);
    anchor.current?.querySelector<HTMLButtonElement>('button[aria-expanded]')?.focus();
  };
  useEffect(() => {
    if (!open) return;
    const selected = anchor.current?.querySelector<HTMLElement>('[role="menuitemradio"][aria-checked="true"]') ?? anchor.current?.querySelector<HTMLElement>('[role="menuitem"], [role="menuitemradio"]');
    selected?.focus({ preventScroll: true });
  }, [open]);
  return (
    <span ref={anchor} className={["ui-as-anchor relative inline-flex", className].filter(Boolean).join(" ")}>
      {trigger({ open, toggle: () => setOpen((o) => !o) })}
      <Popover open={open} onClose={() => setOpen(false)} align={align} side={side} className="ui-as-menu flex max-h-[min(var(--ui-as-menu-max-height,calc(100dvh-12px)),calc(100dvh-12px))] min-w-[168px] flex-col rounded-[calc(12px*var(--squircle-factor,1))] bg-(--card) p-1 shadow-(--shadow-4)">
        {header && <>{header}<hr className="ui-as-menu__rule mx-1.5 my-1 border-0 border-t border-(--line)" /></>}
        {title && <span className="ui-as-menu__title block px-2.5 pt-1.5 pb-1 text-[length:var(--fs-caption)] font-[550] text-(--faint) [font-variation-settings:'opsz'_18]">{title}</span>}
        <MenuList items={items} onPick={pick} />
        {footer && <><hr className="ui-as-menu__rule mx-1.5 my-1 border-0 border-t border-(--line)" />{footer(() => setOpen(false))}</>}
      </Popover>
    </span>
  );
}

/** The page's mode, light or dark, as a menu row – the same switch as the conversation's settings */
function ThemeRow() {
  const mode = usePageMode();
  const setPageMode = useSetPageMode();
  return (
    <div className="ui-as-menu__theme">
      <span>Theme</span>
      <SegmentedControl size="compact" label="Theme" options={["Light", "Dark"]} value={mode === "dark" ? "Dark" : "Light"} onChange={(next) => setPageMode(next === "Dark" ? "dark" : "light")} />
    </div>
  );
}

/** Opens the library's Filter Menu in a popover; the button shows how many filters are on */
export function FilterButton({
  label,
  groups,
  value,
  onChange,
  align = "end",
}: {
  label: string;
  groups: FilterGroup[];
  value: FilterValue;
  onChange: (value: FilterValue) => void;
  align?: "start" | "end";
}) {
  const [open, setOpen] = useState(false);
  const count = Object.values(value).reduce((n, ids) => n + ids.length, 0);
  return (
    <span className="ui-as-anchor">
      <button type="button" className="ui-as-tool ui-as-tool--label" aria-expanded={open} data-active={count > 0 || undefined} onClick={() => setOpen((o) => !o)}>
        <Icon icon={FilterIcon} size={15} />
        {label}
        {count > 0 ? <span className="ui-as-tool__count">{count}</span> : <Icon icon={ArrowDown01Icon} size={13} />}
      </button>
      <Popover open={open} onClose={() => setOpen(false)} align={align} className="ui-as-popover--filter">
        <FilterMenu groups={groups} value={value} onChange={onChange} defaultOpen={groups.map((g) => g.id)} hints={false} title={label} />
      </Popover>
    </span>
  );
}

/** Plain menu of choices in a popover, e.g. a period picker */
export function MenuButton<T extends string>({ value, options, onChange, icon, align = "end", className, label, disabled }: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  icon?: IconGlyph;
  align?: "start" | "end";
  className?: string;
  label?: string;
  disabled?: boolean;
}) {
  const current = options.find(option => option.value === value);
  return <Dropdown align={align} items={options.map(option => ({ label: option.label, checked: option.value === value, onSelect: () => onChange(option.value) }))}
    trigger={({ open, toggle }) => <button type="button" className={["ui-as-tool ui-as-tool--label flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-[calc(9px*var(--squircle-factor,1))] bg-(--card) px-2.5 text-[length:var(--fs-body)] text-(--text) shadow-(--shadow-2) transition-[box-shadow,color] duration-(--motion-fast) ease-(--ease-fast) hover:text-(--ink) hover:shadow-(--shadow-3) [&>svg]:text-(--muted)", className].filter(Boolean).join(" ")} aria-label={label ? `${label}: ${current?.label ?? ""}` : undefined} aria-expanded={open} aria-haspopup="menu" disabled={disabled} onClick={toggle}>
      {icon && <Icon icon={icon} size={15} />}{current?.label}<Icon icon={ArrowDown01Icon} size={13} />
    </button>} />;
}

/** Short confirmation at the bottom of the main area – "Saved to Reports" */
export function useToast() {
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2200);
    return () => window.clearTimeout(t);
  }, [toast]);
  const show = (text: string) => setToast({ id: Date.now(), text });
  const node = toast ? (
    <div key={toast.id} className="ui-as-toast" role="status">
      <Icon icon={Tick02Icon} size={14} />
      {toast.text}
    </div>
  ) : null;
  return [node, show] as const;
}

export function SectionHead({ title, left, right }: { title: string; left?: ReactNode; right?: ReactNode }) {
  return (
    <div className="ui-as-section-head" data-inline={!left || undefined}>
      <h2 className="ui-as-section-head__title">{title}</h2>
      {(left || right) && (
        <div className="ui-as-toolbar">
          <div className="ui-as-toolbar__left">{left}</div>
          <div className="ui-as-toolbar__right">{right}</div>
        </div>
      )}
    </div>
  );
}

export function EmptyState({ title, text, action, tall, icon = File02Icon }: { title: string; text: string; action?: ReactNode; tall?: boolean; icon?: IconGlyph }) {
  return (
    <div className="ui-as-empty mt-4 flex flex-col items-center rounded-[calc(14px*var(--squircle-factor,1))] border border-dashed border-(--line-strong) px-6 pt-12 pb-[52px] text-center data-[tall]:pb-12 max-[761px]:px-[18px] max-[761px]:pt-9 max-[761px]:pb-10 [&>.ui-button]:mt-[18px]!" data-tall={tall || undefined}>
      <span className="ui-as-empty__icon grid size-[42px] place-items-center rounded-[calc(11px*var(--squircle-factor,1))] bg-(--chip) text-(--muted)">
        <Icon icon={icon} size={18} />
      </span>
      <b className="ui-as-empty__title mt-4 text-[length:var(--fs-subtitle)] leading-5 font-[550] text-(--ink) [font-variation-settings:'opsz'_18]">{title}</b>
      <p className="ui-as-empty__text mt-1.5 mb-0 max-w-[430px] text-[length:var(--fs-body)] leading-[19px] text-balance text-(--muted)">{text}</p>
      {action}
    </div>
  );
}

/* ---------- File cards ---------- */

export type FileType = "DOC" | "PDF" | "XLS";
export type FileItem = { name: string; type: FileType; edited?: string };

/** Badge color and label per file type */
const colors: Record<FileType, "blue" | "rose" | "emerald"> = { DOC: "blue", PDF: "rose", XLS: "emerald" };
export const fileKind: Record<FileType, string> = { DOC: "Document", PDF: "PDF", XLS: "Spreadsheet" };

/** A file as a card: preview on a gray stage, name and one line of details below */
export function FileCard({ file, meta }: { file: FileItem; meta: ReactNode }) {
  return (
    <button type="button" className="ui-as-template">
      <span className="ui-as-template__preview">
        <DocPreview type={file.type} color={colors[file.type]} />
      </span>
      <b className="ui-as-template__name">{file.name}</b>
      <span className="ui-as-meta">{meta}</span>
    </button>
  );
}

/**
 * File illustration in the style of the Glass Folder: a tinted sheet behind, a paper page with the file's content,
 * and a small frosted glass tag with the type at its corner. On hover the sheets fan out a little.
 */
function DocPreview({ type, color }: { type: FileType; color: "blue" | "rose" | "emerald" }) {
  return (
    <span className="ui-as-doc" data-color={color} aria-hidden="true">
      <span className="ui-as-doc__art">
        <span className="ui-as-doc__back" />
        <span className="ui-as-doc__page" data-type={type}>
          {type === "XLS" ? (
            <span className="ui-as-sheet">
              {Array.from({ length: 18 }, (_, i) => (
                <i key={i} />
              ))}
            </span>
          ) : (
            <>
              {type === "PDF" ? <span className="ui-as-doc__image" /> : <i className="ui-as-doc__title" />}
              {(type === "PDF" ? [100, 82, 92] : [100, 86, 94, 70, 88]).map((w, i) => (
                <i key={i} className="ui-as-doc__line" style={{ width: `${w}%` }} />
              ))}
            </>
          )}
        </span>
        <span className="ui-as-doc__type">{type}</span>
      </span>
    </span>
  );
}

/** Kept for consumers that import the shell just for its stylesheet. */
export function ShellStyles() {
  return null;
}
