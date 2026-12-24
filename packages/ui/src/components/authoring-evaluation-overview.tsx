import { useState } from "react";
import type { EvaluationReport } from "@dojofoo/agents/evaluation/run";
import type { AuthoringDraft, AuthoringLesson } from "@dojofoo/agents/service";
import { Dropdown, Icon } from "@dojofoo/uix/components/app-shell";
import { Button } from "@dojofoo/uix/components/button";
import { EvalsOverview } from "@dojofoo/uix/components/evals";
import { KpiChart } from "@dojofoo/uix/components/kpi-chart";
import { SegmentedControl } from "@dojofoo/uix/components/segmented-control";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@dojofoo/uix/components/table";
import { ArrowDown01Icon } from "@dojofoo/uix/icons";
import { AuthoringEvaluationReport } from "./authoring-evaluation-report";

type Status = EvaluationReport["status"] | "draft" | "ready" | "inconclusive";
export type DraftEvaluations = {
  enabled: boolean;
  agent: string;
  model?: string;
  statuses: Record<string, Status>;
  lessons: Record<string, {
    report: EvaluationReport | null;
    remaining: number;
    history: Array<{ at: string; met: number; total: number }>;
  }>;
};

const statusLabel: Record<Status, string> = {
  draft: "Draft", ready: "Ready", running: "Running", passed: "Passed", stale: "Out of date",
  "material-failed": "Revise material", "teaching-failed": "Revise teaching", "infrastructure-failed": "Interrupted", inconclusive: "Inconclusive",
};
const stages = { material: "Reviewing material", trial: "Trialing Sensei", teaching: "Judging teaching" };
const date = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const revision = (status: Status) => status === "material-failed" || status === "teaching-failed";
const group = (status: Status) => status === "passed" ? "Passed" : revision(status) ? "Revise" : "Pending";

function advice(report: EvaluationReport | null | undefined, missing: string[]) {
  if (report?.status === "running") return stages[report.stage];
  if (missing.length) return missing.join(" ");
  if (report?.error) return report.error;
  if (!report) return "Run a material review and a simulated lesson with Sensei. Both judges must pass every criterion.";
  if (report.status === "passed") return "Both judges passed the material and simulated teaching. Try the lesson with a learner to check independent understanding.";
  if (report.status === "stale") return "Review the changes and run a new evaluation.";
  const results = report.teaching ?? report.material ?? [];
  const issue = results.flatMap(result => result.verdict.criteria).find(criterion => !criterion.pass);
  return issue?.improvement || issue?.evidence || results.find(result => result.verdict.overall !== "pass")?.verdict.limitation || "Inspect the saved report before retrying.";
}

function stageResult(report: EvaluationReport | null | undefined, key: EvaluationReport["stage"]) {
  if (!report) return "Not run";
  if (report.status === "stale") return "Out of date";
  if (report.stage === key && report.status === "running") return "In progress";
  if (report.stage === key && report.status === "infrastructure-failed") return "Interrupted";
  if (key === "trial") return report.stage === "teaching" ? "Completed" : report.status === "teaching-failed" ? "Failed" : "Not run";
  const panel = report[key];
  return panel ? `${panel.filter(item => item.verdict.overall === "pass").length} / 2 judges passed` : "Not run";
}

export function AuthoringEvaluationOverview({ draft, data, initialId, busy, runningId, unsaved, loadError, runError,
  onReload, onEnabled, onRun, onEdit, onAdd }: {
  draft: AuthoringDraft;
  data: DraftEvaluations | null;
  initialId: string | null;
  busy: boolean;
  runningId: string | null;
  unsaved: boolean;
  loadError: string | null;
  runError: { lessonId: string; message: string } | null;
  onReload(): void;
  onEnabled(enabled: boolean): void;
  onRun(id: string): void;
  onEdit(lesson: AuthoringLesson): void;
  onAdd(): void;
}) {
  const [id, setId] = useState(initialId);
  const [detail, setDetail] = useState(false);
  const [filter, setFilter] = useState("All");
  const rows = draft.lessons.map(lesson => {
    const saved = data?.lessons[lesson.id];
    const report = saved?.report;
    const missing = [...draft.courseChecks, ...lesson.checks].filter(check => !check.ready)
      .flatMap(check => check.findings?.length ? check.findings : [check.label]);
    const inconclusive = report && revision(report.status) && (report.teaching ?? report.material)?.some(result => result.verdict.overall === "insufficient-evidence");
    const status: Status = runningId === lesson.id ? "running" : inconclusive ? "inconclusive" : report?.status ?? (missing.length ? "draft" : "ready");
    return { lesson, status, saved, report, missing, next: advice(report, missing) };
  });
  const selected = rows.find(row => row.lesson.id === id) ?? rows[0];
  const report = selected?.report;
  const active = rows.find(row => row.status === "running");
  const history = selected?.saved?.history ?? [];
  const left = selected?.saved?.remaining;
  const passed = rows.filter(row => row.status === "passed").length;
  const revise = rows.filter(row => revision(row.status)).length;
  const judged = passed + revise;
  const stale = rows.filter(row => row.status === "stale").length;
  const shown = rows.filter(row => filter === "All" || group(row.status) === filter);
  const blocked = !selected ? "Add a lesson to get started." : unsaved ? "Save your edits before evaluating." :
    !data?.enabled ? "Allow model use for this draft first." : selected.missing.length ? "Complete the missing material first." :
    left === 0 ? "All attempts for this lesson have been used." : undefined;
  const stage = active?.report?.status === "running" ? active.report.stage : undefined;
  const message = runError?.lessonId === selected?.lesson.id ? runError?.message : undefined;

  if (detail && report) return <AuthoringEvaluationReport report={report}
    actions={<Button variant="secondary" size="sm" onClick={() => setDetail(false)}>Back to overview</Button>} />;

  return <EvalsOverview
    selector={selected ? <Dropdown title="Evaluate one lesson" className="max-w-[65%]"
      items={rows.map(row => ({ label: row.lesson.title, description: [row.lesson.chapter?.title, statusLabel[row.status]].filter(Boolean).join(" · "),
        checked: row === selected, onSelect: () => setId(row.lesson.id) }))}
      trigger={({ open, toggle }) => <button type="button" className="ui-ev__chip ui-ev__chip--btn min-w-0 max-w-full" aria-expanded={open} aria-haspopup="menu" onClick={toggle}>
        <span className="truncate">{selected.lesson.title}</span><Icon icon={ArrowDown01Icon} size={13} />
      </button>} /> : <span className="ui-ev__chip">No lessons</span>}
    model={data ? data.model ?? `${data.agent} · default` : "—"}
    meta={active ? (stage ? stages[stage] : "Starting…") : report ? `Last run ${date(report.startedAt)}` : "No runs yet"}
    running={Boolean(active)} progress={stage === "teaching" ? 67 : stage === "trial" ? 33 : 0}
    disabled={Boolean(active) || busy || Boolean(blocked) || !selected?.saved || Boolean(loadError)}
    runHint={blocked ?? "Evaluate this lesson using your draft’s model quota"}
    onRun={() => { if (selected) onRun(selected.lesson.id); }}
    notice={<div className="mx-(--ui-ev-pad) mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[length:var(--fs-caption)] text-(--muted)">
      {loadError ? <p role="alert">{loadError} <button type="button" className="underline" onClick={onReload}>Retry</button></p>
        : !data ? <p role="status">Loading evaluations…</p>
        : <label className="inline-flex cursor-pointer items-center gap-2"><input type="checkbox" className="accent-(--brand)" checked={data.enabled}
          disabled={busy || Boolean(active)} onChange={event => onEnabled(event.target.checked)} />Allow evaluations to use model quota for this draft</label>}
      {left !== undefined && <span>{left} {left === 1 ? "attempt" : "attempts"} left for this lesson</span>}
      {unsaved && <span role="status">Showing saved files. Save your edits before evaluating.</span>}
      {active && <span role="status">{active.lesson.title} · {stage ? stages[stage] : "Starting evaluation…"}</span>}
      {message && <p role="alert" className="w-full text-(--ev-fail)">{message}</p>}
    </div>}
    stats={[
      { label: "Pass rate", value: judged ? `${Math.round(passed * 100 / judged)}%` : "—", note: judged ? `${passed} of ${judged} evaluated` : "No current verdicts" },
      { label: "Evaluated", value: data ? String(judged) : "—", unit: ` / ${rows.length}`, note: "Current lessons" },
      { label: "Needs revision", value: data ? String(revise) : "—", note: "Material or teaching" },
      { label: "Out of date", value: data ? String(stale) : "—", note: "Excluded from rate" },
    ]}>
    {history.length > 1 ? <KpiChart key={selected?.lesson.id} className="ui-ev__chart" title="Material criteria met by run"
      value={`${history.at(-1)!.met} / ${history.at(-1)!.total}`} labels={history.map((_, i) => `Run ${i + 1}`)}
      tooltipLabels={history.map(entry => date(entry.at))}
      series={[{ label: "Both judges passed", color: "var(--brand)", values: history.map(entry => entry.met) }]}
      footer="Single-lesson reviews, including earlier revisions. Independent learning remains unassessed." /> :
      <section className="ui-ev__card flex min-w-0 flex-col gap-3 p-4 text-[length:var(--fs-body)]">
        <h3 className="font-medium">Evaluation stages</h3>
        {(["material", "trial", "teaching"] as const).map(key =>
          <div key={key} className="flex flex-wrap justify-between gap-1 border-b border-(--line) pb-2">
            <span>{{ material: "Lesson material", trial: "Sensei simulation", teaching: "Teaching review" }[key]}</span>
            <span className="text-(--muted)">{stageResult(report, key)}</span></div>)}
        <p className="mt-auto text-[length:var(--fs-caption)] text-(--muted)">The simulation supplies the solution. Independent learning remains unassessed.</p>
      </section>}
    <section className="ui-ev__card flex min-w-0 flex-col gap-3 p-4 text-[length:var(--fs-body)]">
      <h3 className="truncate font-medium">{selected ? selected.lesson.title : "Start with one lesson"}</h3>
      <p className="max-h-32 overflow-auto leading-relaxed wrap-anywhere text-(--text)">{selected ? selected.next :
        "Add a lesson, its introduction, Sensei guidance and checks. You can review readiness here before spending an attempt."}</p>
      {selected && left === 0 && <p className="text-(--muted)">All attempts for this lesson have been used.</p>}
      <div className="mt-auto flex flex-wrap gap-2">
        {report && <Button size="sm" variant="secondary" onClick={() => setDetail(true)}>View report</Button>}
        {selected ? <Button size="sm" variant="ghost" onClick={() => onEdit(selected.lesson)}>Edit lesson</Button> :
          <Button size="sm" variant="secondary" disabled={busy || unsaved} onClick={onAdd}>Add lesson</Button>}
      </div>
    </section>
    <section className="ui-ev__cases">
      <div className="ui-ev__cases-head">
        <h2>Lessons <span>{rows.length}</span></h2>
        <SegmentedControl label="Filter lessons" options={["All", "Passed", "Revise", "Pending"]} size="compact" fill value={filter} onChange={setFilter} />
      </div>
      <div className="ui-ev__scroll scroll-fade">
        <Table className="ui-ev__table">
          <colgroup><col className="w-[30%]" /><col className="ui-ev__col-expected w-[18%]" /><col /><col className="w-32" /></colgroup>
          <TableHeader><TableRow><TableHead>Lesson</TableHead><TableHead>Chapter</TableHead><TableHead>Next step</TableHead><TableHead>Result</TableHead></TableRow></TableHeader>
          <TableBody>{shown.map((row, i) => <TableRow key={row.lesson.id} index={i} aria-selected={row === selected} onClick={() => setId(row.lesson.id)}>
            <TableCell><button type="button" className="block w-full truncate text-left" title={row.lesson.title}>{row.lesson.title}</button></TableCell>
            <TableCell><span className="ui-ev__trunc">{row.lesson.chapter?.title ?? "Default"}</span></TableCell>
            <TableCell><span className="ui-ev__trunc" title={row.next}>{row.next}</span></TableCell>
            <TableCell><span className="ui-ev__pill" data-v={row.status === "passed" ? "pass" : revision(row.status) ? "fail" :
              row.status === "running" ? "running" : row.status === "stale" || row.status === "infrastructure-failed" ? "partial" : "queued"}>
              {data ? statusLabel[row.status] : "—"}</span></TableCell>
          </TableRow>)}</TableBody>
        </Table>
        {!shown.length && <p className="p-4 text-center text-sm text-(--muted)">{rows.length ? "No lessons match this filter." : "Your lessons will appear here."}</p>}
      </div>
    </section>
  </EvalsOverview>;
}
