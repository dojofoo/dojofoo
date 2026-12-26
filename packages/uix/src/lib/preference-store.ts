/** A named store persists on this device. An unnamed store lives only for the current mount. */
export function preferenceStore<T>(defaults: T, parse: (saved: unknown) => T, key?: string) {
  let state = defaults;
  if (key && typeof window !== "undefined") {
    try { state = parse(JSON.parse(localStorage.getItem(key) ?? "null")); }
    catch { /* Storage is optional. */ }
  }
  const listeners = new Set<() => void>();
  return {
    snapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    set(next: T) {
      state = next;
      if (key) {
        try { localStorage.setItem(key, JSON.stringify(state)); }
        catch { /* Keep this visit's choices. */ }
      }
      for (const listener of listeners) listener();
    },
  };
}
