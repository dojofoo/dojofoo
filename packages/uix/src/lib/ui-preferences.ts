import { useSyncExternalStore } from "react";
import { preferenceStore } from "./preference-store";
import { useHostedUI } from "./hosted-ui";
import catalog from "../styles/themes/catalog.json";
import { editorSchemes, type EditorSchemeId } from "./code-editor-theme";
import { themeViewTransition } from "./view-transition";

/*
 * The interface's look, chosen by the person using it: a theme (its colors – styles/themes), the editor's color
 * scheme (its syntax colors, chosen apart so the two can be compared and swapped), the type density (Fluid's default
 * or compact step) and the code editor's font size. Standalone owns the document. An embedded app owns only its root.
 */
/** Dojofoo, the default and the one hand-made theme, or an imported one's id (styles/themes/catalog.json) */
export type UiThemeName = "dojofoo" | (string & {});
export type UiDensity = "default" | "compact";
export type UiEditorScheme = "match" | EditorSchemeId;
export type UiPreferences = { theme: UiThemeName; editorScheme: UiEditorScheme; density: UiDensity; editorSize: number };

export const uiThemes: { id: UiThemeName; label: string; note: string; swatches: [string, string, string] }[] = [
  { id: "dojofoo", label: "Default", note: "Neutrals with the brand pink", swatches: ["oklch(0.2046 0 0)", "oklch(0.2645 0 0)", "oklch(0.6321 0.2554 13.98)"] },
  ...(catalog as { id: string; label: string; note: string; swatches: string[] }[]).map(({ id, label, note, swatches }) => ({ id, label, note, swatches: swatches as [string, string, string] })),
];
/** Imported themes set shadcn's colors only; data-ui-derive turns on styles/themes/derive.css for them */
const imported = new Set((catalog as { id: string }[]).map((theme) => theme.id));
/** Monaco sizes on offer, each with a whole-pixel line height near 1.6 */
export const editorSizes = [13, 14, 15, 16.5] as const;
export const editorLineHeight = (size: number) => ({ 13: 20, 14: 22, 15: 24, 16.5: 26 } as Record<number, number>)[size] ?? Math.round(size * 1.6);

/** The scheme each theme pairs with for "Auto": Japan Blues' warm grays take Material's neutral Darker, OpenClaw's
    blue-black Material's Ocean, T3 Chat its app's own Pierre Dark (T3 Code); every other theme takes Vercel, which
    has a light variant. The dark-only schemes stay a dark island in a light page */
const matched: Partial<Record<string, EditorSchemeId>> = { "japan-blues": "material-darker", openclaw: "material-ocean", "t3-chat": "pierre-dark" };
/** The editor's scheme for a theme – a fixed choice, or the theme's match – in its variant for the page's mode: a
    scheme with a light variant turns light on a light page, the others stay dark */
export function resolveEditorScheme(preferences: Pick<UiPreferences, "theme" | "editorScheme">, mode: PageMode = "dark") {
  const id = preferences.editorScheme === "match" ? (matched[preferences.theme] ?? "vercel") : preferences.editorScheme;
  const scheme = editorSchemes.find((item) => item.id === id) ?? editorSchemes[0];
  return mode === "light" && scheme.light ? { ...scheme, ...scheme.light } : scheme;
}
export { editorSchemes };

const defaults: UiPreferences = { theme: "dojofoo", editorScheme: "match", density: "default", editorSize: 16.5 };

function parsePreferences(value: unknown): UiPreferences {
  const saved = { ...defaults, ...value as Partial<UiPreferences> };
  if (!uiThemes.some(theme => theme.id === saved.theme)) saved.theme = defaults.theme;
  if (saved.editorScheme !== "match" && !editorSchemes.some(scheme => scheme.id === saved.editorScheme)) saved.editorScheme = "match";
  if (saved.density !== "compact") saved.density = defaults.density;
  if (!editorSizes.some(size => size === saved.editorSize)) saved.editorSize = defaults.editorSize;
  return saved;
}

export function createUiPreferences(persist: boolean) {
  const store = preferenceStore(defaults, parsePreferences, persist ? "uix:preferences" : undefined);
  return {
    ...store,
    set(patch: Partial<UiPreferences>) {
      const update = () => store.set({ ...store.snapshot(), ...patch });
      if (patch.theme !== undefined && patch.theme !== store.snapshot().theme) themeViewTransition(update);
      else update();
    },
  };
}

const standalone = createUiPreferences(true);
const useUiStore = () => useHostedUI()?.preferences.ui ?? standalone;
export const useSetUiPreferences = () => useUiStore().set;
export function useUiPreferences() {
  const store = useUiStore();
  return useSyncExternalStore(store.subscribe, store.snapshot, () => defaults);
}

export function themeAttributes({ theme, density }: UiPreferences) {
  return { "data-ui-theme": theme, "data-ui-density": density, "data-ui-derive": imported.has(theme) ? "" : undefined };
}

/** The editor's color scheme as it stands: the person's choice, or the theme's match, for the page's mode */
export function useEditorScheme() {
  return resolveEditorScheme(useUiPreferences(), usePageMode());
}

/** The page's mode – the .dark class on <html> that Storybook's toolbar and the app's theme toggle set – followed as it
    changes, and set from the interface (Settings → Appearance) */
export type PageMode = "light" | "dark";
function subscribePageMode(listener: () => void) {
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"] });
  return () => observer.disconnect();
}
const pageMode = (): PageMode => (document.documentElement.matches('.dark, [data-theme="dark"]') ? "dark" : "light");
export function useSetPageMode() {
  return useHostedUI()?.setMode ?? setPageMode;
}
const noSubscription = () => () => {};
export function usePageMode() {
  const hosted = useHostedUI();
  return useSyncExternalStore(hosted ? noSubscription : subscribePageMode, hosted ? () => hosted.mode : pageMode, () => hosted?.mode ?? "dark");
}
export function setPageMode(mode: PageMode) {
  if (pageMode() === mode) return;
  themeViewTransition(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", mode === "dark");
    if (root.dataset.theme) root.dataset.theme = mode;
    root.style.colorScheme = mode;
  });
}
