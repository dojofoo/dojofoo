import { useHostedUI } from "./hosted-ui";
import { createContext, useEffect, useEffectEvent, type Ref } from "react";

export const SearchTarget = createContext<Ref<() => void> | null>(null);

/** Standalone shortcuts apply to the page. A hosted shortcut belongs to the focused app. */
export function useShortcut(handle: (event: KeyboardEvent) => void, enabled = true) {
  const scope = useHostedUI()?.root;
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (scope && (!(event.target instanceof Node) || !scope.current?.contains(event.target))) return;
    handle(event);
  });
  useEffect(() => {
    if (!enabled) return;
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}
