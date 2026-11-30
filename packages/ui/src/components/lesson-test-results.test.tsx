import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LessonTestResults } from "./lesson-test-results";
import { failureLines } from "../lib/lesson-test-results";
import type { TestReport } from "../server/lesson/service";

describe("production lesson results", () => {
  const report: TestReport = { passed: 1, failed: 0, skipped: 1, total: 2, complete: false, tests: [
    { name: "token count", suite: ["vocabulary"], status: "passed", durationMs: 4.123456789, failureMessages: [] },
    { name: "optional case", suite: [], status: "skipped", failureMessages: [] },
  ] };
  const render = (props: Partial<Parameters<typeof LessonTestResults>[0]> = {}) => renderToStaticMarkup(
    <LessonTestResults running={false} filePath="tokenize.ts" onReveal={() => {}} {...props} />,
  );

  it("renders actual pass/skip status in a table with no collapsibles", () => {
    const html = render({ report });
    expect(html).toContain("<table");
    expect(html).toContain('aria-label="Passed"');
    expect(html).toContain('aria-label="Skipped"');
    expect(html).toContain("4.12 ms");
    expect(html).not.toContain("4.123456789");
    expect(html).toContain("1 of 2 checks passed, 1 skipped.");
    expect(html).not.toContain("aria-expanded");
    expect(html).not.toContain('role="checkbox"');
  });

  it("keeps running checks busy even after some test results arrive", () => {
    const html = render({ report, running: true, tests: [report.tests[1]] });
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("1 test finished. Checks are still running…");
    expect(html).toContain("optional case");
    expect(html).not.toContain("token count");
    expect(html).not.toContain("1 of 2 checks passed");
  });

  it("distinguishes not-run, running and aggregate-only results without inventing rows", () => {
    expect(render()).toContain("Run the lesson checks");
    const running = render({ running: true });
    expect(running).toContain("Running lesson checks…");
    expect(running).not.toContain("<table");
    const aggregate = render({ report: { ...report, tests: [] } });
    expect(aggregate).toContain("1 of 2 checks passed, 1 skipped.");
    expect(aggregate).not.toContain("<table");
  });

  const failed: TestReport["tests"][number] = { name: "adds tokens", suite: ["model", "tokens"], status: "failed", durationMs: 12.5,
    failureMessages: ["Expected 2, received 0\n    at tokenize (/workspace/src/tokenize.ts:7:4)", "Another assertion"] };
  const failing = (tests: TestReport["tests"]): TestReport => ({ passed: 0, failed: tests.length, skipped: 0, total: tests.length, complete: true, tests });

  it("shows a failure's nested suites, every assertion and the solution line it can reveal", () => {
    const html = render({ report: failing([failed]), filePath: "src/tokenize.ts" });
    expect(html).toContain('aria-label="Failed"');
    expect(html).toContain("model › tokens / ");
    expect(html).toContain("12.5 ms");
    expect(html).toContain("Expected 2, received 0");
    expect(html).toContain("Another assertion");
    expect(html).toContain(">src/tokenize.ts:7</button>");
  });

  it("does not turn a runner/test-file frame into an editable solution location", () => {
    const report = failing([{ ...failed, failureMessages: [" at test (/workspace/test/tokenize.test.ts:8:1)"] }]);
    expect(render({ report, filePath: "src/tokenize.ts" })).not.toContain("</button>");
    expect(failureLines(report, "src/tokenize.ts")).toEqual([]);
  });

  it("shows literal runner output as text, not Markdown", () => {
    const html = render({ report: failing([{ ...failed, failureMessages: ["```\n<assertion> **literal**\n```"] }]), filePath: "src/tokenize.ts" });
    expect(html).toContain("&lt;assertion&gt; **literal**");
    expect(html).not.toContain("<strong>literal</strong>");
  });

  // The lesson page marks these lines in its editor
  it("marks each failing solution line once, from Windows paths too, and nothing without a report", () => {
    const report = failing([{ ...failed, failureMessages: [
      " at tokenize (C:\\work\\src\\tokenize.ts:9:2)\n at tokenize (C:\\work\\src\\tokenize.ts:9:3)\n at invalid (/work/src/tokenize.ts:0:1)",
    ] }]);
    expect(failureLines(report, "src/tokenize.ts")).toEqual([9]);
    expect(failureLines(null, "src/tokenize.ts")).toEqual([]);
  });
});
