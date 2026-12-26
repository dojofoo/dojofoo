import { preferenceStore } from "./preference-store";
import { useHostedUI } from "./hosted-ui";
import { useSyncExternalStore } from "react";

export type ContentKind = "material" | "video" | "slides" | "code";
export type ContentPreferences = {
  material: { textSize: number; width: "comfortable" | "wide"; resources: "inline" | "panel"; previews: boolean };
  video: { speed: number; captions: boolean; resume: boolean; autoplay: boolean };
  slides: { fit: "window" | "width"; thumbnails: boolean; progress: boolean; reducedMotion: boolean };
  code: { wrap: boolean; lineNumbers: boolean; indentationGuides: boolean; coverage: boolean };
};
export const defaultContentPreferences: ContentPreferences = {
  material: { textSize: 15, width: "comfortable", resources: "inline", previews: true },
  video: { speed: 1, captions: false, resume: true, autoplay: false },
  slides: { fit: "window", thumbnails: false, progress: true, reducedMotion: false },
  code: { wrap: false, lineNumbers: true, indentationGuides: true, coverage: true },
};
const choices: Record<string, readonly unknown[]> = {
  "material.textSize": [13, 15, 17], "material.width": ["comfortable", "wide"], "material.resources": ["inline", "panel"],
  "video.speed": [.75, 1, 1.25, 1.5, 1.75, 2], "slides.fit": ["window", "width"],
};

/** Accept known settings only; old or malformed storage falls back field by field. */
export function parseContentPreferences(value: unknown): ContentPreferences {
  const source = value && typeof value === "object" ? value as Record<string, unknown> : {};
  return Object.fromEntries(Object.entries(defaultContentPreferences).map(([section, defaults]) => {
    const candidate = source[section];
    const saved = candidate && typeof candidate === "object" ? candidate as Record<string, unknown> : {};
    return [section, Object.fromEntries(Object.entries(defaults).map(([field, fallback]) => {
      const entry = saved[field], allowed = choices[`${section}.${field}`];
      return [field, (allowed ? allowed.includes(entry) : typeof entry === typeof fallback) ? entry : fallback];
    }))];
  })) as ContentPreferences;
}
export function createContentPreferences(persist: boolean) {
  const store = preferenceStore(defaultContentPreferences, parseContentPreferences, persist ? "uix:content-preferences" : undefined);
  function set<K extends ContentKind>(section: K, patch: Partial<ContentPreferences[K]>) {
    const current = store.snapshot();
    store.set(parseContentPreferences({ ...current, [section]: { ...current[section], ...patch } }));
  }
  return { ...store, set, reset: (section: ContentKind) => set(section, defaultContentPreferences[section]) };
}

const standalone = createContentPreferences(true);
export const useContentStore = () => useHostedUI()?.preferences.content ?? standalone;
export function useContentPreferences() {
  const store = useContentStore();
  return useSyncExternalStore(store.subscribe, store.snapshot, () => defaultContentPreferences);
}
