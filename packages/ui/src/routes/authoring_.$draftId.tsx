import { LeaveEditorDialog } from "@/components/leave-editor-dialog";
import { CourseBrand, courseHref, courseHost, courseRequest, mentorCommands } from "@/components/course-host";
import { courseEvalsEnabled } from "@/lib/course-evals";
import { courseChapters } from "@dojofoo/config/chapters";
import { AuthoringCourseCard } from "@dojofoo/uix/components/authoring-course-card";
import { AuthoringEvaluationOverview, type DraftEvaluations } from "@/components/authoring-evaluation-overview";
import { courseArt } from "@/lib/course-color";
import { CourseAuthoringSidebar } from "@dojofoo/uix/components/course-authoring-sidebar";
import { useNavigate } from "@tanstack/react-router";
import { Eye, Code } from "@mynaui/icons-react";
import type { EvaluationReport as AuthoringEvalReport } from "@dojofoo/agents/evaluation/run";
import { httpError } from "@/lib/http-error";
import type { AuthoringDraft } from "@dojofoo/agents/service";
import { createFileRoute } from "@tanstack/react-router";
import {
  ExternalLink,
  Refresh as RefreshCw,
} from "@mynaui/icons-react";
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AuthoringFilePreview } from "@/components/authoring-file-preview";
import { AuthoringEvaluationReport } from "@/components/authoring-evaluation-report";
import type { EvaluationSettings } from "@dojofoo/agents/evaluation/settings";
import { TreeTitleMenu, authoringEvaluationStatus } from "@/components/authoring-sidebar";
import { AgentChat } from "@/components/agent-chat";
import { ConversationHistory, type HistoryPick } from "@/components/conversation-history";
import { useWorkspaceAgent } from "@/hooks/use-workspace-agent";
import { CourseContent } from "@/components/course-content";
import { Tooltip } from "@/components/ui/tooltip";
import { useAuthoringFiles } from "@/hooks/use-authoring-files";
import { useAuthoringWatch } from "@/hooks/use-authoring-watch";
import { useAccountMenu } from "@/hooks/use-account-menu";
import { Button as UIXButton } from "@dojofoo/uix/components/button";
import { AgentChatWorkspace } from "@dojofoo/uix/containers/learning-workspace";
import { Icon } from "@dojofoo/uix/components/app-shell";
import { WorkspaceSkeleton } from "@dojofoo/uix/components/workspace-skeleton";
import { Editor, EditorTabs } from "@dojofoo/uix/containers/editor";
import { LessonBrief } from "@dojofoo/uix/components/lesson-brief";
import { BackIcon, DoneIcon, Cancel01Icon, File01Icon, EvalsIcon } from "@dojofoo/uix/icons";

const CodeEditor = lazy(() => import("@dojofoo/uix/containers/code-editor").then(({ CodeEditor }) => ({ default: CodeEditor })));

type ReportResponse = { report: AuthoringEvalReport | null; root: string };
type AuthoringFile = { content: string; label: string; path: string };

function draftFiles(draft: AuthoringDraft) {
  const files = [...draft.rootFiles, ...(draft.chapters ?? []).flatMap(chapter => chapter.files ?? []), ...draft.lessons.flatMap(lesson => lesson.files)];
  return [...new Map(files.map(file => [file.path, file])).values()];
}

/** A draft's authoring page, addressed by the draft's workspace id (D30); `?session=` is only a history pick's */
export const Route = createFileRoute("/authoring_/$draftId")({
  component: AuthoringRoute,
  validateSearch: (search: Record<string, unknown>): { session?: string } => ({
    ...(typeof search.session === "string" ? { session: search.session } : {}),
  }),
});

function AuthoringRoute() {
  const { draftId } = Route.useParams();
  return <AuthoringPage key={draftId} />;
}

function AuthoringPage() {
  const navigate = useNavigate();
  const dashboardCrumb = { label: "Dashboard", icon: <Icon icon={BackIcon} size={14} />, iconOnly: true, onClick: () => { void navigate({ to: "/" }); } };
  const { account, toast } = useAccountMenu();
  const search = Route.useSearch();
  const { draftId } = Route.useParams();
  // The host keeps its own address bar. Use the router's selected draft in both environments.
  function authoringApi(path: string) {
    const url = new URL(path, "http://localhost");
    url.searchParams.set("workspace", draftId);
    return url.pathname + url.search;
  }
  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await courseRequest(authoringApi(path), init);
    if (!response.ok) throw await httpError(response);
    return response.json() as Promise<T>;
  }
  const [workspace, setWorkspace] = useState<AuthoringDraft | null>(null);
  // The conversation the chat asks for: the URL's (a link or a live history pick), or an ended one read-only, which the URL never names (D32)
  const [chatView, setChatView] = useState<{ session?: string; readOnly: boolean }>({ ...(search.session ? { session: search.session } : {}), readOnly: false });
  useEffect(() => { setChatView(current => current.readOnly ? current : { ...(search.session ? { session: search.session } : {}), readOnly: false }); }, [search.session]);
  const [opened, setOpened] = useState<HistoryPick>();
  const show = (next: { session?: string; readOnly: boolean }, replace = false) => {
    setChatView(next);
    void navigate({ to: "/authoring/$draftId", params: { draftId }, search: previous => ({ ...previous, session: next.readOnly ? undefined : next.session }), replace });
  };
  // A switch remounts the conversation, which finds none on the new agent and starts one there; a pick's switch opens the pick in the same update
  const [agentEpoch, setAgentEpoch] = useState(0);
  const workspaceAgent = useWorkspaceAgent({ workspaceId: courseHost ? undefined : draftId, persona: "kyoshi", onSwitched: (_agentId, pick) => {
    setAgentEpoch(epoch => epoch + 1);
    show(pick ? { session: pick.id, readOnly: pick.readOnly } : { readOnly: false }, !pick);
  } });
  const pickConversation = (pick: HistoryPick) => {
    if (pick.agent !== workspaceAgent.selected) workspaceAgent.request(pick.agent, { id: pick.id, readOnly: pick.readOnly });
    else show({ session: pick.id, readOnly: pick.readOnly });
  };
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);
  const [onlyCourseFiles, setOnlyCourseFiles] = useState(true);
  const [scope, setScope] = useState<"course" | "lesson">("course");
  const [view, setView] = useState<"editor" | "preview">("editor");
  const [newLessonId, setNewLessonId] = useState<string | null>(null);
  const [descriptionOpen, setDescriptionOpen] = useState(false);
  const [busy, setBusy] = useState("Loading your dojo…");
  const [error, setError] = useState<string | null>(null);
  const [fileErrors, setFileErrors] = useState<Record<string, string>>({});
  const [trialError, setTrialError] = useState<{ lessonId: string; message: string } | null>(null);
  const [evaluationReport, setEvaluationReport] = useState<AuthoringEvalReport | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [evalsView, setEvalsView] = useState<"overview" | "report">("overview");
  const [evaluationError, setEvaluationError] = useState<{ lessonId: string; source: "load" | "run"; message: string; previousReport?: string } | null>(null);
  const reportLesson = useRef<string | null>(null);
  reportLesson.current = scope === "lesson" ? selectedLessonId : null;
  useEffect(() => { void bootstrap(); }, []);

  const selectedLesson = workspace?.lessons.find(({ id }) => id === selectedLessonId) ?? null;
  const files = useMemo(() => workspace ? draftFiles(workspace) : undefined, [workspace]);
  const editorFiles = useAuthoringFiles(files);
  const { activeFile, draft, setDraft, open: setActiveFilePath } = editorFiles;
  const activeFilePath = activeFile?.path ?? "";
  const dirty = activeFile !== null && draft !== activeFile.content;
  const currentFiles = useRef({ files, dirty: editorFiles.dirty });
  currentFiles.current = { files, dirty: editorFiles.dirty };
  useAuthoringWatch(authoringApi("/api/authoring/changes"), async () => {
    const next = await request<AuthoringDraft>("/api/authoring/draft");
    const nextFiles = draftFiles(next);
    const conflicts = currentFiles.current.files?.filter(file => currentFiles.current.dirty(file)
      && nextFiles.find(candidate => candidate.path === file.path)?.content !== file.content);
    if (conflicts?.length) {
      selectWorkspace(next);
      setError(`Files changed externally: ${conflicts.map(file => file.path).join(", ")}. Your unsaved edits are preserved. Review the changes before saving or refreshing.`);
      return;
    }
    selectWorkspace(next);
  }, setError);
  const previewable = Boolean(activeFile && isAuthoringPreviewable(activeFile.path));
  const unsaved = Boolean(files?.some(editorFiles.dirty));
  const evalReady = !unsaved && workspace && selectedLesson
    ? [...workspace.courseChecks, ...selectedLesson.checks].every(({ ready }) => ready)
    : false;

  // Reports belong to a lesson, not to whichever file happened to be open
  // when the last evaluation finished. Also refresh after agent file changes.
  useEffect(() => {
    setEvaluationReport(null);
    setReportOpen(false);
  }, [selectedLessonId, scope]);

  useEffect(() => {
    if (!courseEvalsEnabled || !selectedLessonId || scope !== "lesson") return;
    const controller = new AbortController();
    const url = new URL(authoringApi("/api/authoring/report"), window.location.origin);
    url.searchParams.set("lessonId", selectedLessonId);
    void courseRequest(url.pathname + url.search, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error("Could not load this lesson's evaluation result. Refresh to try again.");
      const result = await response.json() as ReportResponse;
      if (!controller.signal.aborted) {
        setEvaluationReport(result.report);
        setEvaluationError(current => {
          if (current?.lessonId !== selectedLessonId) return current;
          // A fresh completed report is authoritative, even when Kyoshi ran
          // it outside this button. Null, stale and running reports must not
          // erase a failed request merely because the watcher refreshed.
          const replaced = result.report?.completedAt && result.report.status !== "stale"
            && result.report.directory !== current.previousReport;
          return current.source === "load" || replaced ? null : current;
        });
      }
    }).catch(cause => {
      if (!controller.signal.aborted) setEvaluationError(current => current?.lessonId === selectedLessonId && current.source === "run"
        ? current : { lessonId: selectedLessonId, source: "load", message: errorMessage(cause) });
    });
    return () => controller.abort();
  }, [selectedLessonId, scope, workspace]);

  // Sidebar status per lesson; the watcher refreshes `workspace` on every
  // file or report change, so this follows Kyoshi's evaluations too.
  const [evaluations, setEvaluations] = useState<DraftEvaluations | null>(null);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [reportEpoch, setReportEpoch] = useState(0);
  const [runningId, setRunningId] = useState<string | null>(null);
  const reloadReports = () => setReportEpoch(epoch => epoch + 1);
  useEffect(() => {
    if (!courseEvalsEnabled || !workspace) return;
    const controller = new AbortController();
    void request<DraftEvaluations>("/api/authoring/reports", { signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted) return;
        if (!result.lessons) throw new Error("Missing lesson reports");
        setEvaluations(result);
        setOverviewError(null);
        setEvaluationError(current => {
          if (!current || current.source !== "run") return current;
          const report = result.lessons[current.lessonId]?.report;
          return report?.completedAt && report.status !== "stale" && report.directory !== current.previousReport ? null : current;
        });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setEvaluations(null);
        setOverviewError("Could not load the draft’s evaluations.");
      });
    return () => controller.abort();
  }, [workspace, reportEpoch, reportOpen]);

  const visibleReport = scope === "lesson" && selectedLessonId && evaluationReport?.lessonIds.at(-1) === selectedLessonId ? evaluationReport : null;
  const visibleEvaluationError = scope === "lesson" && evaluationError?.lessonId === selectedLessonId ? evaluationError : null;

  const activeFileLessonId = workspace?.lessons.find((entry) => entry.files.some((file) => file.path === activeFile?.path))?.id;
  useEffect(() => {
    if (!activeFile) return;
    setScope(activeFileLessonId ? "lesson" : "course");
    if (activeFileLessonId) setSelectedLessonId(activeFileLessonId);
  }, [activeFile?.path, activeFileLessonId]);

  useEffect(() => {
    const handleSaveShortcut = (event: KeyboardEvent) => {
      if (!isSaveShortcut(event)) return;
      event.preventDefault();
      if (activeFile && dirty && !busy) void saveActiveFile(activeFile.path, draft);
    };
    window.addEventListener("keydown", handleSaveShortcut);
    return () => window.removeEventListener("keydown", handleSaveShortcut);
  }, [activeFile?.path, busy, dirty, draft]);

  function selectWorkspace(next: AuthoringDraft) {
    setWorkspace(next);
    setSelectedLessonId((current) => next.lessons.some(({ id }) => id === current)
      ? current
      : next.lessons[0]?.id ?? null);

  }

  function selectLessonFile(lesson: AuthoringDraft["lessons"][number], path: string) {
    setReportOpen(false);
    const file = lesson.files.find((entry) => entry.path === path);
    if (!file) return;
    setSelectedLessonId(lesson.id);
    setScope("lesson");
    setActiveFilePath(file.path);
  }

  function selectRootFile(path: string) {
    setReportOpen(false);
    const file = [...(workspace?.rootFiles ?? []), ...(workspace?.chapters ?? []).flatMap(chapter => chapter.files ?? [])].find(entry => entry.path === path);
    if (!file) return;
    setScope("course");
    setActiveFilePath(file.path);
  }

  async function bootstrap() {
    setBusy("Loading your dojo…");
    setError(null);
    try { selectWorkspace(await request<AuthoringDraft>("/api/authoring/draft")); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(""); }
  }

  async function perform(label: string, action: () => Promise<void>) {
    setBusy(label);
    setError(null);
    try { await action(); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(""); }
  }

  async function refreshWorkspace() {
    await perform("Refreshing course files…", async () => {
      selectWorkspace(await request<AuthoringDraft>("/api/authoring/draft"));
    });
  }

  async function addLesson(chapterId?: string) {
    await perform("Adding a lesson…", async () => {
      const created = await request<{
        lessonId: string;
        workspace: AuthoringDraft;
      }>("/api/authoring/lessons", {
        body: JSON.stringify({ title: "Untitled lesson", ...(chapterId ? { chapterId } : {}) }),
        headers: { "content-type": "application/json" },
        method: "POST",
      });
      selectWorkspace(created.workspace);
      setSelectedLessonId(created.lessonId);
      setNewLessonId(created.lessonId);
      setScope("lesson");
      const lesson = created.workspace.lessons.find(({ id }) => id === created.lessonId);
      const firstFile = lesson?.files[0];
      setActiveFilePath(firstFile?.path ?? lesson?.senseiPath ?? "dojo.yaml");
    });
  }

  async function addChapter() {
    await perform("Adding a chapter…", async () => {
      const created = await request<{ chapterId: string; workspace: AuthoringDraft }>("/api/authoring/chapters", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: "New chapter" }),
      });
      selectWorkspace(created.workspace);
      const intro = created.workspace.chapters?.find(chapter => chapter.id === created.chapterId)?.intro;
      if (intro) { setReportOpen(false); setScope("course"); setActiveFilePath(intro.path); }
    });
  }

  async function renameChapter(chapterId: string, title: string) {
    await perform("Renaming chapter…", async () => {
      selectWorkspace(await request<AuthoringDraft>(`/api/authoring/chapters/${encodeURIComponent(chapterId)}`, {
        method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ title }),
      }));
    });
  }

  async function renameLesson(lessonId: string, title: string) {
    await perform("Renaming lesson…", async () => {
      selectWorkspace(await request<AuthoringDraft>(
        `/api/authoring/lessons/${encodeURIComponent(lessonId)}`,
        {
          body: JSON.stringify({ title }),
          headers: { "content-type": "application/json" },
          method: "PATCH",
        }
      ));
      setNewLessonId(null);
    });
  }

  async function renameCourse(title: string) {
    await perform("Renaming course…", async () => {
      selectWorkspace(await request<AuthoringDraft>("/api/authoring/course", {
        body: JSON.stringify({ title }),
        headers: { "content-type": "application/json" },
        method: "PATCH",
      }));
    });
  }

  async function saveActiveFile(path: string, content: string) {
    setBusy("Saving file…");
    setFileErrors(current => { const next = { ...current }; delete next[path]; return next; });
    try {
      const url = authoringFileUrl(path);
      // Hosted editors receive no filesystem notifications while focused.
      if (courseHost) {
        const saved = await request<{ content: string }>(url);
        if (saved.content !== editorFiles.base(path) && saved.content !== content) {
          throw new Error("This file changed elsewhere. Your edits are still here. Copy them before reopening the draft to merge the changes.");
        }
      }
      const next = await request<AuthoringDraft>(url, {
        body: JSON.stringify({ content }),
        headers: { "content-type": "application/json" },
        method: "PUT",
      });
      selectWorkspace(next);
      editorFiles.saved(path, content, draftFiles(next).find(file => file.path === path)?.content);
    } catch (cause) {
      setFileErrors(current => ({ ...current, [path]: errorMessage(cause) }));
    } finally { setBusy(""); }
  }

  async function trialLesson(lessonId: string) {
    // Reserve the tab inside the click gesture, not after asynchronous setup
    // when browsers may block it. Detach its opener before loading the trial.
    const tab = window.open("about:blank", "_blank");
    setTrialError(null);
    if (!tab) {
      setTrialError({ lessonId, message: "Allow pop-ups for this site, then try opening the lesson again." });
      return;
    }
    tab.opener = null;
    tab.document.title = "Preparing lesson…";
    tab.document.body.textContent = "Preparing your lesson. You can return to authoring while it loads.";
    setBusy("Preparing a learner trial…");
    try {
      const trial = await request<{ courseId: string; lessonId: string; workspaceId: string; runId: string }>(
        `/api/authoring/lessons/${encodeURIComponent(lessonId)}/trials`,
        { method: "POST" }
      );
      if (!tab.closed) tab.location.replace(courseHref(`/learn/${encodeURIComponent(trial.runId)}/${encodeURIComponent(trial.lessonId)}`));
    } catch (cause) {
      tab.close();
      setTrialError({ lessonId, message: errorMessage(cause) });
    } finally { setBusy(""); }
  }

  async function allowEvaluations(enabled: boolean) {
    const previous = evaluations;
    setBusy("Saving evaluation settings…");
    setEvaluations(current => current && { ...current, enabled });
    try {
      await request("/api/authoring/evaluation-settings", {
        method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ enabled }),
      });
      reloadReports();
    } catch (cause) {
      setEvaluations(previous);
      setOverviewError(errorMessage(cause));
    }
    finally { setBusy(""); }
  }

  async function runEvals(lessonId: string, fromOverview = false) {
    if (busy || unsaved) return;
    const previousReport = evaluations?.lessons[lessonId]?.report?.directory ?? (reportLesson.current === lessonId ? evaluationReport?.directory : undefined);
    setRunningId(lessonId);
    setBusy("Trialing Sensei and judging teaching…");
    setEvaluationError(null);
    try {
      const settings = await request<EvaluationSettings | null>("/api/authoring/evaluation-settings");
      if (!settings?.enabled) {
        if (!fromOverview && reportLesson.current === lessonId) { setEvalsView("overview"); setReportOpen(true); }
        return;
      }
      const result = await request<ReportResponse>("/api/authoring/evals", {
        body: JSON.stringify({ lessonIds: [lessonId], callId: crypto.randomUUID() }),
        headers: { "content-type": "application/json" },
        method: "POST",
      });
      // The run belongs to the lesson where it started, not the view open
      // when it finishes. Returning to that lesson reads its saved report.
      if (result.report?.status === "infrastructure-failed" && !result.report.directory) {
        throw new Error(result.report.error || "Evaluation could not finish.");
      }
      if (reportLesson.current === lessonId) {
        setEvaluationReport(result.report);
        if (!fromOverview) { setEvalsView("report"); setReportOpen(true); }
      }
    } catch (cause) {
      setEvaluationError({ lessonId, source: "run", message: errorMessage(cause), previousReport });
    } finally { setBusy(""); setRunningId(null); reloadReports(); }
  }

  const brand = <CourseBrand />;
  const shell = { ...account, brand, workspace: "Dojo", sidebarWidth: "18rem", showNews: false, showOnboarding: false };
  function review(path: string, before: string, after: string) {
    const file = files?.find(entry => entry.path === path);
    if (!file || editorFiles.dirty(file) || (before ? file.content.split(before).length !== 2 : file.content !== ""))
      return "This file has changed. Save or refresh before asking Kyoshi for a new suggestion.";
    setView("editor");
    setReportOpen(false);
    setActiveFilePath(path);
    setDraft(file.content.replace(before, () => after), path);
    return "";
  }
  const conversation = courseHost ? workspace && <courseHost.Mentor run={"draft:" + draftId} lesson="" review={review} /> : <><AgentChat key={`${draftId}:${agentEpoch}`} embedded workspaceId={draftId} persona="kyoshi" sessionId={chatView.session} readOnly={chatView.readOnly}
    onOpened={setOpened} onContinued={() => setChatView({ readOnly: false })}
    onSwitchRequest={agentId => { if (opened) workspaceAgent.request(agentId, { id: opened.id, readOnly: false }); }}
    agents={workspaceAgent.agents} onAgentChange={workspaceAgent.request} agentChanging={workspaceAgent.switching}
    clientContext={{ view: { scope, ...(scope === "lesson" && selectedLessonId ? { lessonId: selectedLessonId } : {}),
      ...(activeFilePath ? { file: activeFilePath, unsavedChanges: dirty } : {}),
    } }} onSessionDropped={() => show({ readOnly: false }, true)} />{workspaceAgent.notice}{workspaceAgent.dialog}</>;
  const history = courseHost ? null : <ConversationHistory workspaceId={draftId} persona="kyoshi" current={opened?.id} agents={workspaceAgent.list} onPick={pickConversation} />;
  if (!workspace) return <div className="h-dvh overflow-hidden"><AgentChatWorkspace {...shell} navigation={[
    { id: "files", heading: "Course", items: [], before: !error && <WorkspaceSkeleton label="Loading course files" rows={4} /> },
  ]} crumbs={[dashboardCrumb, { label: "Authoring" }]} askAssistant={false}
    editor={<Editor flush>{error ? <div role="alert" className="p-5 text-sm"><p>{error}</p>
      <UIXButton className="mt-4" disabled={Boolean(busy)} onClick={() => void bootstrap()}>Reload workspace</UIXButton></div>
      : <WorkspaceSkeleton />}</Editor>}
    header={<span className="ui-as-chat__route ui-as-chat__speaker"><span className="ui-as-chat__dot" aria-hidden="true" /><b>Kyoshi</b>{history}</span>}
    conversation={conversation} />
    {toast}</div>;

  const fileLessons = new Map(workspace.lessons.flatMap(lesson => lesson.files.map(file => [file.path, lesson] as const)));
  const manifestDirty = workspace.rootFiles.filter(file => /^(dojo.ya?ml|dojo.json)$/.test(file.path)).some(editorFiles.dirty);
  const sidebarChapters = courseChapters(workspace).map(chapter => ({ ...chapter,
    files: workspace.chapters?.find(entry => entry.id === chapter.id)?.files ?? [],
    lessons: workspace.lessons.filter(lesson => (lesson.chapter?.id ?? "default") === chapter.id).map(lesson => {
      if (!courseEvalsEnabled) return lesson;
      const verdict = evaluations?.statuses[lesson.id];
      const status = authoringEvaluationStatus(verdict);
      return { ...lesson, status: <Tooltip content={status.label} side="right"><span role="img" tabIndex={0} aria-label={status.label} className="flex size-4 shrink-0 items-center justify-center text-[var(--brand)]">
        {verdict === "passed" ? <Icon icon={DoneIcon} size={13} /> : verdict?.endsWith("failed") ? <Icon icon={Cancel01Icon} size={13} /> : <i className="size-1.5 rounded-full bg-current opacity-60" />}
      </span></Tooltip> };
    }),
  }));
  const sidebar = <CourseAuthoringSidebar courseTitle={workspace.name} courseFiles={workspace.rootFiles} chapters={sidebarChapters}
    selectedFile={activeFilePath} showAllFiles={!onlyCourseFiles} onToggleFiles={() => setOnlyCourseFiles(value => !value)} disabled={Boolean(busy) || manifestDirty}
    onSelectFile={path => { const lesson = fileLessons.get(path); if (lesson) selectLessonFile(lesson, path); else selectRootFile(path); }}
    onAddChapter={() => { if (!busy) void addChapter(); }} onAddLesson={id => { if (!busy) void addLesson(id); }}
    onRenameChapter={(id, title) => { void renameChapter(id, title); }} onRenameLesson={(id, title) => { void renameLesson(id, title); }}
    courseMenu={<TreeTitleMenu title={workspace.name} disabled={Boolean(busy)} onRename={title => { void renameCourse(title); }}
      option={{ label: onlyCourseFiles ? "Show all files" : "Show only course files", onSelect: () => setOnlyCourseFiles(value => !value) }} />}
    card={<AuthoringCourseCard course={{ title: workspace.title ?? workspace.name, author: workspace.author, repo: workspace.repository, version: workspace.version,
      language: workspace.language, lessons: workspace.lessons.length, chapters: sidebarChapters.length,
      art: courseArt(workspace.root, workspace.appearance), shader: workspace.appearance?.shader }}
      disabled={Boolean(busy) || manifestDirty} hint={manifestDirty ? "Save your manifest edits before changing the card color." : undefined}
      onColorChange={color => { void perform("Saving card color…", async () => {
        selectWorkspace(await request<AuthoringDraft>("/api/authoring/course", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ appearance: { color } }) }));
      }); }} />} />;
  const selectedChapter = workspace.chapters?.find(chapter => chapter.files?.some(file => file.path === activeFilePath));
  const activeResource = reportOpen ? "authoring:evals" : `file:${activeFilePath}`;
  const evaluationAction = courseEvalsEnabled && scope === "lesson" && selectedLessonId ? <UIXButton size="sm" variant="ghost"
    disabled={Boolean(busy) || !evalReady || evaluations?.lessons[selectedLessonId]?.remaining === 0 || Object.values(evaluations?.statuses ?? {}).includes("running")}
    onClick={() => void runEvals(selectedLessonId)} title={unsaved ? "Save your edits first" : evalReady ? "Evaluate selected lesson with configured models and two judges (uses model quota)" : "Complete the authoring checklist first"} type="button">Evaluate lesson</UIXButton> : null;
  return <div className="h-dvh overflow-hidden">
    {courseHost && <LeaveEditorDialog kind="draft" shouldBlockFn={({ current, next }) => unsaved && current.pathname !== next.pathname} />}
    <AgentChatWorkspace {...shell} navigationTransition={false} contentKind="code" active={activeResource}
      evals={!courseEvalsEnabled ? undefined : evalsView === "report" && visibleReport ? <AuthoringEvaluationReport report={visibleReport} actions={<>
        <UIXButton size="sm" variant="secondary" onClick={() => setEvalsView("overview")}>Overview</UIXButton>{evaluationAction}</>} /> :
        <AuthoringEvaluationOverview draft={workspace} data={evaluations} busy={Boolean(busy)} unsaved={unsaved}
          initialId={runningId ?? selectedLessonId} runningId={runningId} loadError={overviewError}
          runError={evaluationError?.source === "run" ? evaluationError : null} onReload={reloadReports}
          onEnabled={enabled => void allowEvaluations(enabled)} onRun={id => void runEvals(id, true)}
          onAdd={() => { setReportOpen(false); void addLesson(workspace.chapters?.[0]?.id); }}
          onEdit={lesson => {
            const file = lesson.files.find(file => file.path === lesson.senseiPath) ?? lesson.files[0];
            if (file) selectLessonFile(lesson, file.path);
            else selectRootFile("dojo.yaml");
          }} />}
      evalsOpen={courseEvalsEnabled && reportOpen} onEvalsOpenChange={open => { if (open) setEvalsView(visibleReport ? "report" : "overview"); setReportOpen(open); }}
      navigation={[
        ...(courseEvalsEnabled ? [{ id: "authoring-views", items: [{ id: "authoring:evals", label: "Evals", icon: EvalsIcon }] }] : []),
        { id: "authoring-files", items: [], before: sidebar },
      ]}
      onNavigate={id => { if (courseEvalsEnabled && id === "authoring:evals") { setEvalsView("overview"); setReportOpen(true); } }}
      crumbs={[
        dashboardCrumb,
        { label: workspace.name || "Untitled dojo", onClick: () => selectRootFile(workspace.rootFiles[0]?.path ?? "dojo.yaml") },
        ...(scope === "lesson" && selectedLesson ? [{ label: selectedLesson.title }] : []),
      ]}
      askAssistant={false}
      commands={[...mentorCommands("Kyoshi"), { id: "files", label: "Files", commands: (files ?? []).map(file => ({
        id: `open:${file.path}`, label: file.label, hint: fileLessons.get(file.path)?.title ?? workspace.name,
        icon: <Icon icon={File01Icon} size={16} />, keywords: file.path,
      })) }]}
      onCommand={id => {
        if (id === "host:inspect") courseHost?.inspect();
        else if (id.startsWith("open:")) {
          const path = id.slice(5);
          const lesson = fileLessons.get(path);
          if (lesson) selectLessonFile(lesson, path);
          else selectRootFile(path);
        }
      }}
      editor={<Editor flush className="h-full" tabs={
        <EditorTabs mode="authoring" label="Authoring workspace" active={activeFilePath}
          tabs={editorFiles.tabs.paths.flatMap((path) => { const file = files?.find((entry) => entry.path === path); return file ? [{ path, label: file.label, dirty: editorFiles.dirty(file) }] : []; })}
          onSelect={setActiveFilePath} onClose={editorFiles.close} onMove={editorFiles.move} />
      } actions={busy || previewable || (courseHost && dirty) ? <div role="toolbar" aria-label="Authoring file actions" className="ml-auto flex min-w-0 items-center gap-2">
        {busy ? <span role="status" className="min-w-0 break-words px-2 text-xs text-[var(--fluid-muted)]">{busy}</span> : null}
        {courseHost && dirty && activeFile && <UIXButton size="sm" disabled={!!busy} onClick={() => void saveActiveFile(activeFile.path, draft)}>Save</UIXButton>}
        {previewable ? <ViewToggle label={view === "preview" ? "Switch to code" : "Switch to preview"}
          onClick={() => setView(view === "preview" ? "editor" : "preview")}>
          {view === "preview" ? <EditorFileIcon /> : <PreviewFileIcon />}
        </ViewToggle> : null}
      </div> : undefined}><div className="flex h-full min-h-0 flex-col" data-testid="authoring-lesson-pane">
            <section className="flex min-h-0 flex-1 flex-col" data-testid="authoring-workspace">
              <div className="min-h-0 flex-1 overflow-auto">
                {view === "preview" && previewable
                  ? activeFile && <AuthoringFilePreview key={activeFile.path} path={activeFile.path} source={draft} workspace={workspace} />
                  : activeFile
                    ? <Suspense fallback={<WorkspaceSkeleton label="Loading editor" />}>
                        <CodeEditor
                          key={workspace.root}
                          code={draft}
                          coverage={false}
                          filePath={activeFile.path}
                          language={authoringEditorLanguage(activeFile.path)}
                          lessonApiBase=""
                          request={courseRequest}
                          documentationUrl={authoringApi("/api/authoring/language/hover")}
                          onChange={setDraft}
                          onSave={content => { if (activeFile && dirty && !busy) void saveActiveFile(activeFile.path, content); }}
                          readOnly={false}
                        />
                      </Suspense>
                    : <p className="p-6 text-sm text-muted-foreground">Open a file from the course or lesson sidebar.</p>}
              </div>
            </section>
            {error ? <div role="alert" className="flex items-start gap-3 border-t border-dashed px-5 py-2 text-sm text-destructive"><p className="flex-1">{error}</p>
              <UIXButton disabled={Boolean(busy)} onClick={() => void bootstrap()}>Reload workspace</UIXButton>
              <button type="button" className="shrink-0 underline" onClick={() => setError(null)}>Dismiss</button></div> : null}
            {fileErrors[activeFilePath] ? <div role="alert" className="flex items-start gap-3 border-t border-dashed px-5 py-2 text-sm text-destructive">
              <p className="flex-1">{activeFilePath}: {fileErrors[activeFilePath]}</p>
              <button type="button" className="shrink-0 underline" onClick={() => setFileErrors(current => { const next = { ...current }; delete next[activeFilePath]; return next; })}>Dismiss</button>
            </div> : null}
            {visibleEvaluationError ? <div role="alert" className="flex items-start gap-3 border-t border-dashed px-5 py-2 text-sm text-destructive">
              <p className="flex-1">Evaluation · {selectedLesson?.title ?? selectedLessonId}: {visibleEvaluationError.message}</p>
              <button type="button" className="shrink-0 underline" onClick={() => setEvaluationError(null)}>Dismiss</button>
            </div> : null}
            {scope === "lesson" && trialError?.lessonId === selectedLessonId ? <div role="alert" className="flex items-start gap-3 border-t border-dashed px-5 py-2 text-sm text-destructive">
              <p className="flex-1">Trial · {selectedLesson?.title ?? selectedLessonId}: {trialError.message}</p>
              <button type="button" className="shrink-0 underline" onClick={() => setTrialError(null)}>Dismiss</button>
            </div> : null}
            <div className="flex min-h-11 shrink-0 flex-wrap justify-end border-t border-[var(--line-soft)]">
              <div className="flex flex-wrap items-center justify-end gap-1 p-1">
                <WorkspaceAction icon={<RefreshCw className="size-3.5" />} disabled={Boolean(busy)} onClick={() => void refreshWorkspace()}>Refresh</WorkspaceAction>
                {visibleReport ? <WorkspaceAction disabled={false} onClick={() => { setEvalsView("report"); setReportOpen(!reportOpen); }}>{reportOpen ? "Hide evaluation" : "Evaluation results"}</WorkspaceAction> : null}
                {evaluationAction}
                {/* Trial is the main action: the lesson as a learner takes it, in a new tab */}
                {scope === "lesson" && selectedLesson ? <UIXButton size="sm" icon={<ExternalLink className="size-3.5" />} disabled={Boolean(busy)} onClick={() => void trialLesson(selectedLesson.id)} type="button">Trial</UIXButton> : null}
              </div>
            </div>
      </div></Editor>}
      details={<LessonBrief title={scope === "course" ? selectedChapter?.title ?? workspace.name : selectedLesson?.title ?? workspace.name}>
        <CourseContent basePath={null} workspaceId="" diagrams={false}>
          {(scope === "course" ? selectedChapter ? selectedChapter.intro?.content : workspace.intro?.content : selectedLesson?.intro?.content)?.replace(/^# [^\n]+\n+/, "")
            || ""}
        </CourseContent>

      </LessonBrief>}
      header={<span className="ui-as-chat__route ui-as-chat__speaker"><span className="ui-as-chat__dot" aria-hidden="true" /><b>Kyoshi</b>{history}<span className="ui-as-chat__speaker-note">Master of Senseis and course shaper</span></span>}
      conversation={conversation}>
    </AgentChatWorkspace>
    {toast}
  </div>;

}

function isAuthoringPreviewable(path: string): boolean {
  return path === "dojo.yaml" || /\.(?:md|mdx|json)$/u.test(path);
}

function authoringEditorLanguage(path: string): "json" | "markdown" | "typescript" | "yaml" {
  if (path.endsWith(".yaml") || path.endsWith(".yml")) return "yaml";
  if (path.endsWith(".json")) return "json";
  if (/\.mdx?$/u.test(path)) return "markdown";
  return "typescript";
}

function WorkspaceAction({ children, icon, disabled, onClick }: { children: ReactNode; icon?: ReactNode; disabled: boolean; onClick: () => void }) {
  return <UIXButton size="sm" variant="ghost" icon={icon} disabled={disabled} onClick={onClick} type="button">{children}</UIXButton>;
}

function ViewToggle({ children, label, onClick }: { children: ReactNode; label: string; onClick: () => void }) {
  return (
    <Tooltip content={label} side="bottom">
      <UIXButton size="sm" variant="ghost" aria-label={label} icon={children} onClick={onClick} />
    </Tooltip>
  );
}

function PreviewFileIcon() {
  return (
    <Eye aria-hidden="true" className="size-4" />
  );
}

function EditorFileIcon() {
  return (
    <Code aria-hidden="true" className="size-4" />
  );
}

function errorMessage(cause: unknown): string { return cause instanceof Error ? cause.message : String(cause); }

export function authoringFiles(
  workspace: AuthoringDraft,
  lesson: AuthoringDraft["lessons"][number] | null
): AuthoringFile[] {
  if (!lesson) return workspace.rootFiles;
  return lesson.files;
}

export function authoringFileUrl(path: string): string {
  return `/api/authoring/files/${path.split("/").map(encodeURIComponent).join("/")}`;
}

export function isSaveShortcut(event: Pick<KeyboardEvent, "ctrlKey" | "key" | "metaKey">): boolean {
  return (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s";
}
