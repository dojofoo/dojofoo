import { useHostedUI } from "@dojofoo/uix/lib/hosted-ui";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

const key = "dojofoo.sidebar";
const SidebarState = createContext<{ collapsed: boolean; onCollapsedChange: (collapsed: boolean) => void } | null>(null);

/** One sidebar for every page: whether it's folded to the icon rail lives above the routes (and is remembered), so a page
    opens with the sidebar as the last one left it */
export function SidebarStateProvider({ children }: { children: ReactNode }) {
  const persist = useHostedUI()?.preferences.persist ?? true;
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => { try { if (persist && localStorage.getItem(key) === "rail") setCollapsed(true); } catch {} }, [persist]);
  const onCollapsedChange = useCallback((next: boolean) => {
    setCollapsed(next);
    try { if (persist) localStorage.setItem(key, next ? "rail" : "open"); } catch {}
  }, [persist]);
  const value = useMemo(() => ({ collapsed, onCollapsedChange }), [collapsed, onCollapsedChange]);
  return <SidebarState.Provider value={value}>{children}</SidebarState.Provider>;
}

/** The shared sidebar's state for an AppShell (none outside the provider: the shell keeps its own) */
export const useSidebarState = () => useContext(SidebarState) ?? {};
