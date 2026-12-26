export * from "./schema.js";
import type { CourseValue } from "./schema.js";

export type PreferenceScope = "lesson" | "course" | "challenge";
export type Preferences = Record<string, string | number | boolean>;
export type Baseline = {
  skill: string; count: number; misses: number; overlaps: number; medianMs: number | null; bestMs?: number;
};

export interface ViewContext {
  root: HTMLElement;
  props: Record<string, CourseValue>;
  challenge?: { id: string; title: string };
  preferences: { course: Preferences; lesson: Preferences; challenge?: Preferences };
  save(scope: PreferenceScope, values: Preferences): void;
  openSettings(tab: string): void;
  setModifier(id: string, active: boolean): void;
  setFigure(frame?: string | null): void;
  ready(enabled: boolean): void;
  keyboard(input: HTMLElement, onActionChange?: (action: string | null) => void, options?: {
    spaceToAdvance?: boolean; balanceFigureWith?: Element; figureSlot?: Element;
    focusPrompt?: string; dimOnBlur?: boolean; hideButton?: boolean;
  }): void;
  observe(values: { context: string; samples: {
    atMs: number; elapsedMs: number; miss: boolean; overlap: boolean; skills: string[];
  }[] }): void;
  report(metrics: Record<string, number | boolean>, summary: string, evidence?: Record<string, CourseValue>,
    receive?: (baselines: Baseline[], personalBest?: { previous: number; score: number }) => void): void;
}

export type CourseView = (context: ViewContext) => void | Promise<void>;
