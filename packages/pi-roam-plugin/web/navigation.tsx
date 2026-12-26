// Roam owns the address and Home tile. Only the single-slot Home needs a second link.
import { HomeApp } from "@earendil-works/pi-roam/v1/home";
import { PiMark, useCommand, createPortal, homePath, navigate, useLinkHref, useMe, useMessageText, useRegistry } from "@earendil-works/pi-roam/v1/web";
import { OpenMenu } from "@earendil-works/pi-roam/v1/web/commands";
import { Theme } from "@earendil-works/pi-roam/v1/web/chrome";
import { BuildingLogo, HomeParts, type HomeTileProps } from "@earendil-works/pi-roam/v1/web/home";
import { usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { CoursesApp } from "../contract.ts";
import { messages } from "../messages.ts";
import { courseArt, courseColor, ChaptersIcon, SearchTarget, runViewTransition, usePageMode } from "../dist/uix.js";
import blackLogo from "../dist/dojofoo-black.svg?url";
import monoLogo from "../dist/dojofoo-mono.svg?url";

// Let Roam own the shortcut and UIX own the dialog and focus restoration.
export function CourseWindow({ hidden, children }: { hidden?: boolean; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const search = useRef<(() => void) | null>(null);
  useCommand(OpenMenu, hidden ? undefined : () => {
    root.current?.querySelector<HTMLElement>('[data-composer-field] [role="textbox"]')?.focus({ preventScroll: true });
    search.current?.();
  });
  return <div ref={root} hidden={hidden} className="h-full w-full min-w-0">
    <SearchTarget.Provider value={search}>{children}</SearchTarget.Provider>
  </div>;
}

const dark = matchMedia("(prefers-color-scheme: dark)");
function watchTheme(update: () => void) {
  dark.addEventListener("change", update);
  return () => dark.removeEventListener("change", update);
}
export function useRoamMode() {
  const [theme] = usePreference(Theme);
  const systemDark = useSyncExternalStore(watchTheme, () => dark.matches);
  return theme === "system" ? (systemDark ? "dark" : "light") : theme;
}

export function OpenInDojo() {
  const light = useRoamMode() === "light";
  return <span data-dojo-root="" data-ui-font="common">
    <span className={`inline-flex items-center gap-1 font-sans text-[length:var(--fs-caption)] leading-(--lh-caption) [font-variation-settings:var(--fw-semibold)] ${light ? "text-black" : "text-white"}`}>
      Open in <img alt="Dojo.foo" width={42} height={20} src={light ? blackLogo : monoLogo} />
    </span>
  </span>;
}

// The top line of the shared wordmark, without the FOO ribbon.
function DojoIcon() {
  const logo = useRoamMode() === "light" ? blackLogo : monoLogo;
  return <svg aria-hidden="true" width="1em" height="1em" viewBox="0 0 2225 2225">
    <svg y="705" width="2225" height="815" overflow="hidden">
      <image href={logo} x="-171" width="2567" height="1210.9" />
    </svg>
  </svg>;
}

export function CourseFolderIcon({ name, depth, summary }: {
  name: string; depth: number; summary?: Record<string, unknown> | null;
}) {
  const mask = useId();
  if (depth === 2) return <DojoIcon />;
  if (depth > 3) return <ChaptersIcon capOnly />;
  const initial = Array.from(name.trim())[0]?.toUpperCase();
  const id = typeof summary?.course === "string" ? summary.course : name.toLowerCase().replaceAll(" ", "-");
  const color = courseColor(courseArt(id, {
    color: typeof summary?.color === "string" ? summary.color : undefined,
    hue: typeof summary?.hue === "number" ? summary.hue : undefined,
  }));
  return <svg aria-hidden="true" width="1em" height="1em" viewBox="0 0 20 20">
    <mask id={mask}>
      <rect width="20" height="20" fill="white" />
      <text x="10" y="14.5" fill="black" fontSize="13" fontWeight="800" textAnchor="middle">{initial}</text>
    </mask>
    <path mask={`url(#${mask})`} fill={color} d="M10 1C17.6 1 19 2.4 19 10S17.6 19 10 19 1 17.6 1 10 2.4 1 10 1Z" />
  </svg>;
}

// Wait for the shell before capturing its logo in the legacy Home transition.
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

export function CoursesTile({ onTile }: HomeTileProps) {
  const me = useMe();
  const owner = me?.kind === "person" && me.owner;
  const title = useMessageText()(messages.message("title"));
  const parts = useRegistry(HomeParts);
  // 1.10 re-renders its first contributor with a single "tile". Give that slot
  // to the next plugin (normally the tour) before paint. Newer Home draws both.
  const [legacy, setLegacy] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!owner || legacy) return;
    const tile = document.querySelector<HTMLElement>('[data-home-app] [data-app-tile="tile"]');
    if (tile) setLegacy(tile);
  });
  const Next = legacy && Array.from(parts?.values() ?? []).find(({ value }) => value.component !== CoursesTile)?.value.component;
  useLayoutEffect(() => {
    if (Next) return;
    onTile(owner ? { title, path: homePath([], CoursesApp), glyph: {
      columns: 4, cells: [
        [0, 0, "coral"], [0, 1, "coral"], [0, 2, "yellow"], [1, 0, "coral"], [1, 3, "yellow"],
        [2, 0, "blue"], [2, 3, "yellow"], [3, 0, "blue"], [3, 3, "cyan"],
        [4, 0, "blue"], [4, 1, "cyan"], [4, 2, "cyan"],
      ],
    } } : null);
  }, [onTile, owner, title, Next]);
  return Next && legacy ? <><Next onTile={onTile} /><LegacyTile tile={legacy} /></> : null;
}

function LegacyTile({ tile }: { tile: HTMLElement }) {
  const mode = useRoamMode();
  const href = useLinkHref();
  const glyph = tile.querySelector("[data-glyph]");
  const title = glyph?.nextElementSibling;
  if (!tile.parentElement || !glyph || !title) return null;
  return createPortal(
    <div data-dojo-root="">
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

export function HomeBrand() {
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
