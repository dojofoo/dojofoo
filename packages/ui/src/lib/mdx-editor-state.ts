import type { TestReport } from "@/server/lesson/service";

type Loaded = { file: string; code: string; report: TestReport | null };
export type MdxEditorState = { status: "loading" } | { status: "load-failed"; error: string }
  | (Loaded & { status: "editing" | "checking" }) | (Loaded & { status: "check-failed"; error: string });
export type MdxEditorEvent = { type: "retry-load" } | { type: "loaded"; data: Loaded } | { type: "load-failed"; error: string }
  | { type: "edited"; code: string } | { type: "check-requested" } | { type: "checked"; report: TestReport } | { type: "check-failed"; error: string };

/** Editing -> checking -> editing/check-failed. Loading has its own recovery
 * path; edits and repeated checks cannot race an in-flight check. */
export function mdxEditorTransition(state: MdxEditorState, event: MdxEditorEvent): MdxEditorState {
  switch (event.type) {
    case "retry-load": return state.status === "load-failed" ? { status: "loading" } : state;
    case "loaded": return state.status === "loading" ? { status: "editing", ...event.data } : state;
    case "load-failed": return state.status === "loading" ? { status: "load-failed", error: event.error } : state;
    case "edited": return state.status === "editing" || state.status === "check-failed" ? { status: "editing", file: state.file, code: event.code, report: null } : state;
    case "check-requested": return state.status === "editing" || state.status === "check-failed" ? { status: "checking", file: state.file, code: state.code, report: null } : state;
    case "checked": return state.status === "checking" ? { status: "editing", file: state.file, code: state.code, report: event.report } : state;
    case "check-failed": return state.status === "checking" ? { status: "check-failed", file: state.file, code: state.code, report: null, error: event.error } : state;
  }
}
