import type { PreferenceScope, Preferences, ViewContext } from "./index.js";

/** Keep one store per view and scope. The host replaces the entire record on save. */
export function usePreferences(view: Pick<ViewContext, "preferences" | "save">, scope: PreferenceScope) {
  let values = { ...view.preferences[scope] };
  return {
    get(key: string) { return values[key]; },
    update(patch: Preferences) {
      values = { ...values, ...patch };
      view.save(scope, values);
    },
  };
}

/** Bind a single unmodified key for this view without stealing typing from editable controls. */
export function onShortcut(key: string, run: () => void) {
  function handle(event: KeyboardEvent) {
    if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.ctrlKey ||
      event.metaKey || event.shiftKey || event.key !== key) return;
    if (event.target instanceof HTMLElement &&
        (event.target.isContentEditable || event.target.closest("input, textarea, select, button, [role=textbox]"))) return;
    event.preventDefault();
    run();
  }
  window.addEventListener("keydown", handle);
  return () => window.removeEventListener("keydown", handle);
}
