import { createContext, useContext, type RefObject } from "react";
import type { createPreferences } from "../hosted/root";
import type { PageMode } from "./ui-preferences";

export type Appearance = { mode: PageMode; setMode(mode: PageMode): void };
export const HostedUI = createContext<(Appearance & {
  root: RefObject<HTMLElement | null>;
  preferences: ReturnType<typeof createPreferences>;
}) | undefined>(undefined);
export const useHostedUI = () => useContext(HostedUI);
