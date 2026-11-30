import { describe, expect, it } from "vitest";
import { formatKataContext, formatLessonContext, lessonCapabilities, uiCapabilities, type DojoLessonContext, type KataContext } from ".";

describe("lesson capability registry", () => {
  it("contains only production lesson tools", () => {
    expect(Object.values(lessonCapabilities).map(({ tool }) => tool)).toEqual([
      "dojo_context",
      "dojo_lesson_verify",
      "dojo_lesson_complete",
      "dojo_learner_observe",
    ]);
  });

  it("names UI capabilities under the dojo namespace", () => {
    expect(uiCapabilities.ask).toEqual({
      method: "dojo.ui.ask",
      tool: "dojo_ui_ask",
      description: expect.any(String),
    });
    expect(uiCapabilities.show).toEqual({
      method: "dojo.ui.show",
      tool: "dojo_ui_show",
      description: expect.any(String),
    });
  });
});

it("preserves source-linked historical statements without converting them into mastery claims", () => {
  const context: DojoLessonContext = {
    phase: "resume", course: { id: "course", completedLessons: [] },
    lesson: { id: "second", title: "Second", objective: "Practice", state: "ongoing" },
    learner: {
      file: { path: "kata.ts", language: "typescript", content: "const n = 1;" }, latestCheck: null,
      evidence: [{ kind: "transcript-excerpt", role: "user", text: "I am still unsure.", truncated: false,
        source: { lessonId: "first", sessionId: "native-session", messageId: "native-session:1", sha256: "captured-hash" } }],
    },
  };
  const [metadata] = formatLessonContext(context).split("\n");
  expect(JSON.parse(metadata!).learner.evidence).toEqual(context.learner.evidence);
  expect(JSON.parse(metadata!).learner).not.toHaveProperty("mastery");
});

it("formatKataContext prints the file's lines, or that it is unchanged, never an empty file", () => {
  const context: DojoLessonContext = {
    phase: "start", course: { id: "course", completedLessons: [] },
    lesson: { id: "first", title: "First", objective: "Practice", state: "ongoing" },
    learner: { file: { path: "first.ts", language: "typescript", content: "export const answer = 0;" }, latestCheck: null },
  };
  const kata: KataContext = {
    kind: "kata", hash: "hash", course: { id: "course", title: "Course" }, guidance: "",
    lesson: { id: "first", source: "# First", fragmentIds: [] }, context,
  };
  expect(formatKataContext(kata)).toBe(formatLessonContext(context));
  expect(formatKataContext(kata)).toContain("L1: export const answer = 0;");
  const unchanged = formatKataContext({ ...kata, fileUnchanged: true,
    context: { ...context, learner: { ...context.learner, file: { ...context.learner.file, content: "" } } } });
  expect(unchanged).toContain("The learner's file is unchanged since you last read it.");
  expect(unchanged).not.toContain("L1:");
  expect(JSON.parse(unchanged.split("\n")[0]!).learner.file).toEqual({ path: "first.ts", language: "typescript" });
});

it("renders authoritative one-based line references without changing raw context", () => {
  const context: DojoLessonContext = {
    phase: "start",
    course: { id: "course", completedLessons: [] },
    lesson: { id: "lesson", title: "Lesson", objective: "Practice", state: "ongoing" },
    learner: {
      file: { path: "kata.ts", language: "typescript", content: "\r\n// note\r\n\r\nreturn [];\r\n" },
      latestCheck: null,
    },
  };
  const original = structuredClone(context);
  const text = formatLessonContext(context);
  expect(text).toContain("L1: \nL2: // note\nL3: \nL4: return [];\nL5: ");
  expect(text).toContain("1-based");
  expect(text).toContain('"path":"kata.ts"');
  expect(text).not.toContain('"content":');
  expect(context).toEqual(original);
});
