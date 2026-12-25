import { Icon as UIXIcon } from "@dojofoo/uix/components/app-shell";
import { EditorTabs } from "@dojofoo/uix/containers/editor";
import { Cancel01Icon, DoneIcon } from "@dojofoo/uix/icons";
import { EditorTestResults, type EditorTestResult } from "@dojofoo/uix/components/editor-test-results";
import { lessonTestResults } from "../lib/lesson-test-results";
import type { TestReport } from "../server/lesson/service";

export function LessonTestResults({ report, running, tests = [], filePath, onReveal }: {
  report?: TestReport | null;
  running: boolean;
  tests?: TestReport["tests"];
  filePath: string;
  onReveal?: (location: NonNullable<EditorTestResult["location"]>) => void;
}) {
  const rows = lessonTestResults(running ? tests : report?.tests ?? [], filePath);
  const status = running ? (rows.length ? `${rows.length} ${rows.length === 1 ? "test" : "tests"} finished. Checks are still running…` : "Running lesson checks…")
    : report ? `${report.passed} of ${report.total} checks passed${report.failed ? `, ${report.failed} failed` : ""}${report.skipped ? `, ${report.skipped} skipped` : ""}.`
    : "Run the lesson checks to see test results.";
  return <section aria-label="Lesson checks" aria-busy={running} className="flex h-full min-h-0 flex-col">
    <p role="status" className={running || !rows.length ? "px-4 py-3 font-mono text-sm text-muted-foreground" : "sr-only"}>{status}</p>
    {rows.length > 0 && <div className="min-h-0 flex-1"><EditorTestResults tests={rows} onReveal={onReveal} /></div>}
  </section>;
}

type LessonTab = "code" | "tests";

export function LessonTabs({ file, active, onSelect, report, dirty }: {
  file: string; active: LessonTab; onSelect(tab: LessonTab): void; report: TestReport | null; dirty?: boolean;
}) {
  return <EditorTabs mode="learning" label="Lesson workspace" active={active}
    onSelect={path => { if (path === "code" || path === "tests") onSelect(path); }}
    tabs={[
      { path: "code", label: <span className="font-mono">{file}</span>, dirty, panelId: "code-panel" },
      { path: "tests", panelId: "tests-panel", label: <><TestStateIcon report={report} /><span>Tests</span><span className="text-xs text-muted-foreground">{testPercentage(report)}</span></> },
    ]} />;
}

function TestStateIcon({ report }: { report: TestReport | null }) {
  const glyph = report?.failed ? Cancel01Icon : report?.passed ? DoneIcon : undefined;
  return <span role="img" aria-label={report ? `${report.passed} of ${report.total} tests passed` : "Tests not run"}
    className="inline-flex size-3.5 items-center justify-center text-[var(--brand)]">
    {glyph ? <UIXIcon icon={glyph} size={14} /> : <span className="size-1 rounded-full bg-current" />}
  </span>;
}

function testPercentage(report: TestReport | null): string {
  if (!report || report.total === 0) return "—";
  return `${Math.round((report.passed / report.total) * 100)}%`;
}
