import { useCourses } from "@/components/course-host";
import { useState } from "react";
import { EvalsReportPanel } from "@dojofoo/uix/components/evals";
import { Button } from "@dojofoo/uix/components/button";
import type { CourseSection } from "@dojofoo/components/server";
import type { InteractiveSnapshot } from "@/server/interactive/service";
import { TeachingMarkdown } from "./teaching-markdown";

export function MdxCourseReview({ snapshot, workspaceId, onRefresh }: { snapshot: InteractiveSnapshot; workspaceId: string; onRefresh(): void }) {
  const { request: courseRequest } = useCourses();
  const { course, state } = snapshot.structure!;
  const [selected, setSelected] = useState<string>();
  const [exportState, setExportState] = useState<{ status: "idle" | "pending" | "disabled" } | { status: "exported"; url: string } | { status: "failed"; message: string }>({ status: "idle" });
  async function exportRun() {
    setExportState({ status: "pending" });
    try {
      const response = await courseRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/courses/${encodeURIComponent(snapshot.dojo)}/interactive/review/export`, { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setExportState(result.status === "disabled" ? { status: "disabled" } : { status: "exported", url: result.url });
    } catch (error) { setExportState({ status: "failed", message: error instanceof Error ? error.message : String(error) }); }
  }
  const sections = new Map<string, CourseSection>();
  const visit = (section: CourseSection) => { sections.set(section.id, section); section.children.forEach(visit); };
  visit(course);
  const hooks = state.events.filter(event => event.type === "hook.completed");
  const completions = state.events.filter(event => event.type === "lesson.completed");
  const checks = Object.entries(state.checks);
  const event = state.events.find(item => item.id === selected);
  const section = event && sections.get(event.section);
  const findings = [
    ...(hooks.length ? [{ key: "hooks", criterion: "One execution per hook", judge: "Recorded state", stage: "Run",
      status: new Set(hooks.map(item => `${item.section}/${item.hookId}`)).size === hooks.length ? "pass" as const : "revise" as const,
      evidence: `${hooks.length} stored hook executions. This checks recorded execution identity, not learning.`, onInspect: () => setSelected(hooks[0].id) }] : []),
    ...(completions.length ? [{ key: "completion", criterion: "One completion per lesson", judge: "Recorded state", stage: "Run",
      status: new Set(completions.map(item => item.section)).size === completions.length ? "pass" as const : "revise" as const,
      evidence: `${completions.length} confirmed lesson transitions.`, onInspect: () => setSelected(completions[0].id) }] : []),
    ...checks.filter((entry): entry is [string, Extract<typeof entry[1], { report: object }>] => Boolean(entry[1].report)).map(([id, check]) => ({ key: check.id, criterion: `Checks: ${sections.get(id)?.title ?? id}`, judge: "Declared checks", stage: "Activity",
      status: check.report.complete ? "pass" as const : "revise" as const, evidence: `${check.report.passed}/${check.report.total} declared check commands passed. Source ${check.sourceHash.slice(0, 12)}.` })),
  ];
  return <section aria-label="Course run inspection" className="space-y-5">
    <EvalsReportPanel label="Course run evaluation" title="Recorded course journey"
      subtitle={`Run ${state.id} · revision ${state.revision.slice(0, 12)}`}
      actions={<><Button size="sm" variant="secondary" onClick={onRefresh}>Refresh results</Button>
        <Button size="sm" variant="secondary" disabled={exportState.status === "pending"} onClick={() => { void exportRun(); }}>Export to Langfuse</Button></>}
      findings={findings}
      limitations={[
        { key: "browser", label: "Rendering and recovery: unassessed here", text: "Use the independent browser trial and its screenshots to verify presentation, reload, restart, and failed-save recovery." },
        { key: "learning", label: "Learning and teaching quality: unassessed", text: "Navigation and completion do not establish understanding or Sensei/Kyoshi quality. Inspect actual learner work and teaching dialogue for those questions." },
      ]}
      note="The run records confirmed actions. Viewing these results does not start an evaluation or contact an external service." />
    {exportState.status === "disabled" && <p role="status">Export is disabled. Local evidence remains available.</p>}
    {exportState.status === "failed" && <p role="alert">{exportState.message}</p>}
    {(exportState.status === "exported" || state.exported) && <a href={exportState.status === "exported" ? exportState.url : state.exported!.url} target="_blank" rel="noreferrer">Open this run in Langfuse</a>}
    <h3>Recorded steps ({state.events.length})</h3>
    <ol className="space-y-2">{state.events.map((item, index) => <li key={item.id}>
      <Button size="sm" variant="secondary" aria-pressed={selected === item.id} onClick={() => setSelected(item.id)}>
        {index + 1}. {item.type} · {sections.get(item.section)?.title ?? item.section} · {item.actor}
      </Button>
    </li>)}</ol>
    {event && <section aria-label="Selected step evidence" className="space-y-3">
      <h3>{event.type}</h3><p>{section?.source} · {state.revision.slice(0, 12)}</p>
      {section && <TeachingMarkdown source={section.document.filter(node => node.kind === "markdown").map(node => node.value).join("\n\n")} />}
      <pre className="overflow-auto rounded-lg bg-muted p-4">{JSON.stringify(event, null, 2)}</pre>
    </section>}
  </section>;
}
