import { useEffect, useState } from "react";
import { Button } from "@dojofoo/uix/components/button";
import { EvalsReportPanel } from "@dojofoo/uix/components/evals";
import type { SlideTrial } from "@/lib/slide-trial";
import { TeachingMarkdown } from "./teaching-markdown";

export function SlideCourseReview({ endpoint }: { endpoint: string }) {
  const [trial, setTrial] = useState<SlideTrial | null>(null);
  const [selected, setSelected] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [exportUrl, setExportUrl] = useState<string>();
  const [exportNotice, setExportNotice] = useState<string>();
  async function exportRun() {
    setBusy(true); setError(undefined); setExportNotice(undefined);
    try {
      const response = await fetch(`${endpoint}/export`, { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      if (result.status === "disabled") setExportNotice("Export is disabled. Check DO_NOT_TRACK and the server's Langfuse configuration.");
      else setExportUrl(result.url);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Export failed."); }
    finally { setBusy(false); }
  }
  async function load(start = false) {
    setBusy(true); setError(undefined);
    try {
      const response = await fetch(endpoint, { method: start ? "POST" : "GET" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not read the recorded run.");
      setTrial(result); setExportUrl(result?.exported?.url); if (start) setSelected(undefined);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not read the run."); }
    finally { setBusy(false); }
  }
  useEffect(() => { void load(); }, [endpoint]);
  const event = trial?.events.find(item => item.id === selected);
  return <section aria-label="Course run inspection" className="space-y-5">
    <EvalsReportPanel label="Course journey evaluation" title={trial ? "Recorded course journey" : "No recorded journey yet"}
      subtitle={trial ? `Run ${trial.id} · revision ${trial.revision.slice(0, 12)}` : "Start recording before navigating the course."}
      error={error} actions={<><Button size="sm" disabled={busy} onClick={() => { void load(true); }}>Record a new run</Button>
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => { void load(); }}>Refresh results</Button>
        {trial && <Button size="sm" variant="secondary" disabled={busy} onClick={() => { void exportRun(); }}>Export to Langfuse</Button>}</>}
      findings={[...(trial?.findings ?? []).filter(item => item.status !== "unassessed").map(item => ({
        key: item.criterion, criterion: item.criterion, judge: "Recorded state checks", stage: "Journey",
        status: item.status === "pass" ? "pass" as const : "revise" as const, evidence: item.explanation,
        onInspect: item.evidence.length ? () => setSelected(item.evidence[0]) : undefined,
      })), ...(trial?.browserChecks ?? []).map(item => ({ key: `browser:${item.criterion}`, criterion: item.criterion,
        judge: "Playwright", stage: "Browser trial", status: item.status === "pass" ? "pass" as const : "revise" as const, evidence: item.explanation }))]}
      limitations={(trial?.findings ?? []).filter(item => item.status === "unassessed" && !trial?.browserChecks?.some(check => check.criterion === item.criterion)).map(item => ({ key: item.criterion, label: `${item.criterion}: unassessed`, text: item.explanation }))}
      note="These results describe recorded behavior. Completing slides is not proof of learning." />
    {exportNotice && <p role="status">{exportNotice}</p>}
    {exportUrl && <a href={exportUrl} target="_blank" rel="noreferrer">Open this run in Langfuse</a>}
    {trial && <><h3>Recorded steps ({trial.events.length})</h3>
      <ol className="space-y-2">{trial.events.map((item, index) => <li key={item.id}>
        <Button size="sm" variant="secondary" aria-pressed={selected === item.id} onClick={() => setSelected(item.id)}>
          {index + 1}. {item.action} · {item.chapter} · {item.slide}{item.error ? " · failed" : ""}
        </Button>
      </li>)}</ol>
      {event && <section aria-label="Selected step evidence" className="space-y-2"><h3>{event.action} · {event.chapter}</h3>
        {trial.material?.[`${event.chapter}/${event.slide}`] && <TeachingMarkdown source={trial.material[`${event.chapter}/${event.slide}`].content} />}
        <p>{event.at}</p><pre className="overflow-auto rounded-[var(--box-radius)] bg-[var(--surface-3)] p-4">{JSON.stringify({ before: event.before, after: event.after, error: event.error }, null, 2)}</pre>
      </section>}
    </>}
  </section>;
}
