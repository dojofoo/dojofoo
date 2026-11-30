import { expect, it } from "vitest";
import { visualizedLines } from "./editor-lines";

// Which lines the editor marks, failed over covered, is pinned through the Editor story (tests/editor.spec.ts). A host's
// test run can also report lines outside the file; no story supplies them, so ignoring them is pinned here.
it("ignores run feedback for lines the file doesn't have", () => {
  expect(visualizedLines(4, { "0": 1, "1": 0, "2": 3, "8": 1 }, [3, -1, 10])).toEqual([{ line: 2, status: "covered" }, { line: 3, status: "failed" }]);
});
