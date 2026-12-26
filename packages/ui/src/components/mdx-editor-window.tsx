import { useCourses } from "@/components/course-host";
import { useEffect, useReducer, useState, type ReactNode } from "react";
import { CodeEditor, Editor } from "@dojofoo/uix/containers/editor";
import { LessonTabs, LessonTestResults } from "./lesson-test-results";
import { Button } from "@dojofoo/uix/components/button";
import type { TestReport } from "@/server/lesson/service";
import { mdxEditorTransition } from "@/lib/mdx-editor-state";

export function MdxEditorWindow({ endpoint, onChanged, navigation = true, children }: { endpoint: string; onChanged(): void; navigation?: boolean; children?: ReactNode }) {
  const { request: courseRequest } = useCourses();
  const [tab, select] = useState<"code" | "tests">("code");
  const [state, send] = useReducer(mdxEditorTransition, { status: "loading" });
  useEffect(() => {
    if (state.status !== "loading") return;
    let active = true;
    void courseRequest(endpoint).then(response => response.json()).then(result => {
      if (!active) return;
      if (result.error) { send({ type: "load-failed", error: result.error }); return; }
      send({ type: "loaded", data: result });
    }).catch(cause => { if (active) send({ type: "load-failed", error: cause instanceof Error ? cause.message : String(cause) }); });
    return () => { active = false; };
  }, [endpoint, state.status]);
  async function check() {
    if (state.status !== "editing" && state.status !== "check-failed") return;
    select("tests");
    send({ type: "check-requested" });
    try {
      const saved = await courseRequest(endpoint, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: state.code }) });
      if (!saved.ok) throw new Error((await saved.json()).error);
      const checked = await courseRequest(`${endpoint}/check`, { method: "POST" });
      const result = await checked.json();
      if (!checked.ok) throw new Error(result.error);
      send({ type: "checked", report: result as TestReport }); onChanged();
    } catch (cause) { send({ type: "check-failed", error: cause instanceof Error ? cause.message : String(cause) }); }
  }
  if (state.status === "loading") return <p role="status">Loading editor…</p>;
  if (state.status === "load-failed") return <section><p role="alert">{state.error}</p><Button onClick={() => send({ type: "retry-load" })}>Retry loading editor</Button></section>;
  const { file, code, report } = state;
  const busy = state.status === "checking";
  return <Editor flush className="h-full" tabs={<LessonTabs file={file.split("/").at(-1) ?? file} report={report} active={tab} onSelect={select} />}
    actions={navigation ? <nav aria-label="Editor navigation"><Button size="sm" disabled={busy || !file} onClick={() => { void check(); }}>{busy ? "Checking…" : "Check work"}</Button></nav> : undefined}>
    <div className="h-full" hidden={tab !== "code"} id="code-panel" role="tabpanel">
      <CodeEditor code={code} filePath={file} language={file.endsWith(".ts") ? "typescript" : "javascript"}
        lessonApiBase="" coverage={false} readOnly={busy} onChange={code => send({ type: "edited", code })} />
    </div>
    <div className="h-full overflow-auto" hidden={tab !== "tests"} id="tests-panel" role="tabpanel">
      {state.status === "check-failed" ? <p role="alert" className="p-3 text-sm text-destructive">{state.error}</p>
        : <LessonTestResults filePath={file} report={report} running={busy} />}
      {children}
    </div>
  </Editor>;
}
