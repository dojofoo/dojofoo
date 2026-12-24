import { useEffect, useReducer, type ReactNode } from "react";
import { CodeEditor, Editor, EditorStatus, EditorTabs } from "@dojofoo/uix/containers/editor";
import { EditorTestResults } from "@dojofoo/uix/components/editor-test-results";
import { Button } from "@dojofoo/uix/components/button";
import { lessonTestResults } from "@/lib/lesson-test-results";
import type { TestReport } from "@/server/lesson/service";
import { mdxEditorTransition } from "@/lib/mdx-editor-state";

export function MdxEditorWindow({ endpoint, onChanged, navigation = true, children }: { endpoint: string; onChanged(): void; navigation?: boolean; children?: ReactNode }) {
  const [state, send] = useReducer(mdxEditorTransition, { status: "loading" });
  useEffect(() => {
    if (state.status !== "loading") return;
    let active = true;
    void fetch(endpoint).then(response => response.json()).then(result => {
      if (!active) return;
      if (result.error) { send({ type: "load-failed", error: result.error }); return; }
      send({ type: "loaded", data: result });
    }).catch(cause => { if (active) send({ type: "load-failed", error: cause instanceof Error ? cause.message : String(cause) }); });
    return () => { active = false; };
  }, [endpoint, state.status]);
  async function check() {
    if (state.status !== "editing" && state.status !== "check-failed") return;
    send({ type: "check-requested" });
    try {
      const saved = await fetch(endpoint, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: state.code }) });
      if (!saved.ok) throw new Error((await saved.json()).error);
      const checked = await fetch(`${endpoint}/check`, { method: "POST" });
      const result = await checked.json();
      if (!checked.ok) throw new Error(result.error);
      send({ type: "checked", report: result as TestReport }); onChanged();
    } catch (cause) { send({ type: "check-failed", error: cause instanceof Error ? cause.message : String(cause) }); }
  }
  if (state.status === "loading") return <p role="status">Loading editor…</p>;
  if (state.status === "load-failed") return <section><p role="alert">{state.error}</p><Button onClick={() => send({ type: "retry-load" })}>Retry loading editor</Button></section>;
  const { file, code, report } = state;
  const busy = state.status === "checking";
  return <Editor tabs={<EditorTabs mode="learning" label="Lesson files" tabs={[{ path: file, label: file.split("/").at(-1) }]} active={file} onSelect={() => {}} />}
    actions={navigation ? <nav aria-label="Editor navigation"><Button size="sm" disabled={busy || !file} onClick={() => { void check(); }}>{busy ? "Checking…" : "Check work"}</Button></nav> : undefined}
    status={<>{report && <><EditorStatus passed={report.passed} total={report.total} /><EditorTestResults tests={lessonTestResults(report.tests, file)} /></>}
      {state.status === "check-failed" && <p role="alert" className="p-3 text-sm text-destructive">{state.error}</p>}{children}</>}>
    <div className="h-80 min-h-0"><CodeEditor code={code} filePath={file} language={file.endsWith(".ts") ? "typescript" : "javascript"}
      lessonApiBase="" coverage={false} readOnly={busy} onChange={code => send({ type: "edited", code })} /></div>
  </Editor>;
}
