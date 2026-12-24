import { expect, it } from "vitest";
import { mdxEditorTransition, type MdxEditorState } from "./mdx-editor-state";

it("keeps failed loading separate from a failed check and allows recovery", () => {
  const failed = mdxEditorTransition({ status: "loading" }, { type: "load-failed", error: "Offline" });
  expect(failed.status).toBe("load-failed");
  expect(mdxEditorTransition(failed, { type: "retry-load" })).toEqual({ status: "loading" });
  const editing: MdxEditorState = { status: "editing", file: "a.mjs", code: "original", report: null };
  const checking = mdxEditorTransition(editing, { type: "check-requested" });
  expect(mdxEditorTransition(checking, { type: "edited", code: "changed during check" })).toBe(checking);
  const rejected = mdxEditorTransition(checking, { type: "check-failed", error: "Cannot save" });
  expect(rejected).toMatchObject({ status: "check-failed", code: "original" });
  expect(mdxEditorTransition(rejected, { type: "check-requested" }).status).toBe("checking");
  expect(mdxEditorTransition(rejected, { type: "edited", code: "revised" })).toMatchObject({ status: "editing", code: "revised", report: null });
});
