import type { EvaluationReport } from "@dojofoo/agents/evaluation/run";
import { EvalsReportPanel, type EvalsFinding } from "@dojofoo/uix/components/evals";
import type { ReactNode } from "react";

const statuses: Record<EvaluationReport["status"], string> = {
  running: "Evaluation running",
  passed: "Tested scenarios passed",
  "material-failed": "Material needs revision",
  "teaching-failed": "Teaching needs revision",
  "infrastructure-failed": "Evaluation could not finish",
  stale: "Evaluation report is out of date",
};

export function AuthoringEvaluationReport({ report, actions }: { report: EvaluationReport; actions?: ReactNode }) {
  const findings: EvalsFinding[] = [];
  const limitations: Array<{ key: string; label: string; text: string }> = [];
  for (const stage of ["material", "teaching"] as const) {
    for (const [index, result] of (report[stage] ?? []).entries()) {
      const label = `${stage === "material" ? "Material" : "Teaching"} · ${result.judge}`;
      limitations.push({ key: `${stage}:${index}`, label, text: result.verdict.limitation });
      result.verdict.criteria.forEach((criterion, criterionIndex) => findings.push({
        key: `${stage}:${index}:${criterionIndex}`, criterion: criterion.id, judge: result.judge,
        stage: stage === "material" ? "Material" : "Teaching",
        status: criterion.pass ? "pass" : report.decisions?.[stage]?.disputed?.some(({ id }) => id === criterion.id) ? "disputed" : "revise",
        evidence: criterion.evidence || "No evidence was recorded.", improvement: /^none( needed)?\.?$/iu.test(criterion.improvement) ? undefined : criterion.improvement,
      }));
    }
  }
  const context = [
    report.lessonIds.length > 1 && report.priorLessons !== "teach" && `Completed before this trial: ${report.lessonIds.slice(0, -1).join(" · ")}. These lessons were not re-evaluated.`,
    "The simulation supplies the code edits. Independent learning remains unassessed.",
  ];
  const timestamp = Date.parse(report.startedAt);
  return <EvalsReportPanel title={statuses[report.status]} subtitle={[report.lessonIds.at(-1), report.stage,
    report.runtime?.agent, report.runtime?.model, Number.isFinite(timestamp) && new Date(timestamp).toLocaleString(),
    report.materialHash && `Snapshot ${report.materialHash.slice(0, 8)}`,
  ].filter(Boolean).join(" · ")}
    notice={context.filter(Boolean).join(" ")}
    error={report.error} findings={findings} limitations={limitations} actions={actions} note="Simulation evidence, not a guarantee of learning outcomes." />;
}
