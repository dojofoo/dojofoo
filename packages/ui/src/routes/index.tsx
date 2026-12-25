import { courseRequest, CourseBrand, courseHost, mentorCommands } from "@/components/course-host";
import type { CourseAppearance } from "@dojofoo/config";
import type { MdxCourse } from "@dojofoo/components/server";
import { CourseCredit } from "@/components/course-credit";
import type { CoursePosition } from "@/server/control/routes";
import { AiMagicIcon } from "@dojofoo/uix/icons";
import { StreamedChatMessage } from "@/components/chat/streamed-message";
export { StreamedChatMessage, evaluationSummary } from "@/components/chat/streamed-message";
import { AppShell, Dropdown, Icon as UIXIcon, MenuButton, type ShellSection } from "@dojofoo/uix/components/app-shell";
import { AgentChatWorkspace } from "@dojofoo/uix/containers/learning-workspace";
import { Composer } from "@dojofoo/uix/containers/assistant-home";
import { LessonBrief } from "@dojofoo/uix/components/lesson-brief";
import { lessonResources } from "@/lib/lesson-resources";
import { WorkspaceSkeleton } from "@dojofoo/uix/components/workspace-skeleton";
import { CourseCard, courseColor } from "@dojofoo/uix/components/course-card";
import { Button as UIXButton } from "@dojofoo/uix/components/button";
import { Editor } from "@dojofoo/uix/containers/editor";
import { LearningLibrary } from "@dojofoo/uix/containers/learning-library";
import { DashboardPalette } from "@/components/dashboard-palette";
import { ArrowDown01Icon, BackIcon } from "@dojofoo/uix/icons";
import { LocalDashboard, type LocalSetup } from "@/components/local-onboarding";
import { ClientOnly, createFileRoute, useBlocker, useNavigate, type ShouldBlockFn } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import type { UIMessage } from "@tanstack/ai-react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  RefreshAlt as RotateCcw,
  Save as SaveIcon,
  Undo as Undo2,
} from "@mynaui/icons-react";
import { CourseContent } from "@/components/course-content";
import { LessonTabs, LessonTestResults } from "@/components/lesson-test-results";
import { failureLines } from "@/lib/lesson-test-results";
import { TerminalOutput } from "@dojofoo/uix/components/terminal-output";
import { ChatTranscript } from "@/components/chat/assistant-response";
import type { AskUserAnswer } from "@dojofoo/ui/ask-user-questions";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@dojofoo/ui/dialog";
import { useChatScroll } from "@/hooks/use-chat-scroll";
import { useAccountMenu } from "@/hooks/use-account-menu";
import { useWorkspaceAgent } from "@/hooks/use-workspace-agent";
import { ConversationHistory, type HistoryPick } from "@/components/conversation-history";
import { courseArt } from "@/lib/course-color";
import { dashboardNavigation, dashboardNavigationKey } from "@/lib/dashboard-navigation";
import { httpError } from "@/lib/http-error";
import { launchFetch } from "@/lib/launch-token";
import { lessonQuery, runQuery } from "@/lib/learn-queries";
import type { LessonSnapshot, TestReport } from "@/server/lesson/service";
import { emitLessonEvent } from "@/lib/lesson-events";
import type { JsonRpcRequest } from "@/server/session/protocol";
import type { AnchoredChatEvent } from "@/lib/chat-timeline";
import type { CheckReportState, GuardViolation } from "@dojofoo/protocol";
import { AgentChat } from "@/components/agent-chat";
import { usePageSocket, type PageSocketMessage } from "@/hooks/use-page-socket";
import { type CodeHighlight } from "@/lib/code-highlight";

const CodeEditor = lazy(() => import("@dojofoo/uix/containers/code-editor").then(({ CodeEditor }) => ({ default: CodeEditor })));

export const Route = createFileRoute("/")({ component: () => <LocalDashboard>{setup => <CourseIndex setup={setup} />}</LocalDashboard> });

type ActiveCourse = {
  canUpdate?: boolean;
  author?: string;
  credit?: MdxCourse["credit"];
  appearance?: CourseAppearance;
  position?: CoursePosition;
  workspaceId: string;
  runId: string | null;
  dojo: string;
  title: string;
  description: string;
  language: string;
  framework: string | null;
  tags: string[];
  mode: "katas" | "interactive";
  kata: string | null;
  path: string;
  workspaceName: string;
  lastSeenAt: number;
  selected: boolean;
  sessionId: string | null;
  sessions: Array<{ lessonId: string; sessionId: string }>;
};

type AuthoringDraft = { appearance?: CourseAppearance; workspaceId: string; name: string; description: string; mode: string; lastSeenAt: number };

type LessonCheckEvent = {
  lesson: LessonSnapshot;
  observation: import("@/server/lesson/service").CheckObservation;
};

type CheckCard = { observationId: string; report: TestReport; state?: CheckReportState };
/** The check the tests panel follows: none, one Sensei or another tab started, or the page's own Check, named by its request id, which
 *  that check's notifications carry. Sensei's checks and other tabs' carry none or another, so they never become this page's card.
 *  The cards are the conversation's: one per Check this page ran, labelled with what Sensei saw (D16) */
type Checks = { tests: TestReport["tests"]; cards: CheckCard[] } & ({ status: "idle" | "running" } | { status: "own"; id: string });
type CheckEvent = { type: "check"; id: string } | { type: "ended"; id?: string | number } | { type: "cleared" }
  | { type: "started" | "failed"; checkId?: string | number } | { type: "test"; checkId?: string | number; test: TestReport["tests"][number] }
  | { type: "completed"; checkId?: string | number; observation: LessonCheckEvent["observation"] }
  | { type: "report"; observationId: string; state: CheckReportState };

function checks(state: Checks, event: CheckEvent): Checks {
  const { tests, cards } = state;
  if (event.type === "cleared") return { ...state, cards: [] };
  if (event.type === "report") return { ...state, cards: cards.map(card => card.observationId === event.observationId
    // A seen report stays seen; a later "sent" for it changes nothing
    ? { ...card, state: card.state === "seen" ? "seen" : event.state } : card) };
  if (event.type === "check") return state.status === "own" ? state : { status: "own", id: event.id, tests, cards };
  // The own check's answer, a failed request or a closed socket: its completed notification ended it first, unless that never came
  if (event.type === "ended") return state.status === "own" && event.id === state.id ? { status: "idle", tests, cards } : state;
  // While the page's own Check runs, the tests panel follows it, not a check Sensei or another tab started meanwhile
  if (state.status === "own" && event.checkId !== state.id) return state;
  if (event.type === "started") return state.status === "own" ? { ...state, tests: [] } : { status: "running", tests: [], cards };
  if (event.type === "test") return { ...state, tests: [...tests, event.test] };
  if (event.type !== "completed" || state.status !== "own") return { status: "idle", tests, cards };
  const { observation } = event;
  return { status: "idle", tests, cards: [...cards.filter(card => card.observationId !== observation.id), { observationId: observation.id, report: observation.report }] };
}

function lessonApi(workspaceId: string, courseId: string, lessonId: string): string {
  return `/api/workspaces/${encodeURIComponent(workspaceId)}/courses/${encodeURIComponent(courseId)}/lessons/${encodeURIComponent(lessonId)}`;
}

async function assertResponse(response: Response): Promise<Response> {
  if (response.ok) return response;
  const body = await response.text();
  throw new Error(body || `Request failed (${response.status})`);
}

function CourseIndex({ setup }: { setup: LocalSetup }) {
  const navigate = useNavigate();
  const [courses, setCourses] = useState<ActiveCourse[]>([]);
  const { account, toast } = useAccountMenu();
  const [coursesLoading, setCoursesLoading] = useState(true);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [drafts, setDrafts] = useState<AuthoringDraft[]>([]);
  const [creatingCourse, setCreatingCourse] = useState(false);
  const [authoringError, setAuthoringError] = useState<string>();
  const [error, setError] = useState<string | null>(null);
  const [language, setLanguage] = useState("all");
  const [sortBy, setSortBy] = useState("recent");
  const [updating, setUpdating] = useState<string>();
  const [notice, setNotice] = useState("");
  const loadCourses = () => courseRequest("/api/control/courses")
      .then(async (response) => {
        if (!response.ok) throw new Error(`Could not load active courses (${response.status})`);
        return response.json() as Promise<ActiveCourse[]>;
      })
      .then(setCourses)
      .catch((cause: Error) => setError(cause.message))
      .finally(() => setCoursesLoading(false));
  useEffect(() => { void loadCourses(); }, []);

  async function updateCourse(course: ActiveCourse) {
    if (updating) return;
    setUpdating(course.dojo);
    setNotice("Checking " + course.title + " for updates…");
    try {
      const response = await launchFetch("/api/control/courses/" + encodeURIComponent(course.dojo) + "/update", { method: "POST" });
      if (!response.ok) throw await httpError(response);
      await loadCourses();
      setNotice(course.title + " is up to date.");
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "Course update failed.");
    } finally { setUpdating(undefined); }
  }
  useEffect(() => {
    courseRequest("/api/control/authoring")
      .then((response) => response.ok ? response.json() as Promise<AuthoringDraft[]> : [])
      .then(setDrafts)
      .catch(() => setDrafts([]));
  }, []);

  const languages = [...new Set(courses.map(course => course.language))].sort();
  const visibleCourses = courses.filter(course => language === "all" || course.language === language).sort((left, right) => {
    if (sortBy === "name") return left.title.localeCompare(right.title);
    return sortBy === "oldest" ? left.lastSeenAt - right.lastSeenAt : right.lastSeenAt - left.lastSeenAt;
  });
  const openCourse = (courseId: string) => { const course = courses.find(item => item.dojo === courseId); if (course?.runId) void navigate({ to: "/learn/$runId/{-$lessonId}", params: { runId: course.runId } }); };

  async function createCourse() {
    if (creatingCourse) return;
    setCreatingCourse(true);
    setAuthoringError(undefined);
    try {
      const response = await courseRequest("/api/control/authoring", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "New course" }) });
      if (!response.ok) throw await httpError(response);
      const draft = await response.json() as AuthoringDraft;
      setDrafts(previous => [draft, ...previous.filter(item => item.workspaceId !== draft.workspaceId)]);
      await navigate({ to: "/authoring/$draftId", params: { draftId: draft.workspaceId } });
    } catch (error) { setAuthoringError(error instanceof Error ? error.message : "Could not create the draft."); }
    finally { setCreatingCourse(false); }
  }

  async function deleteCourse(id: string, authoring = false) {
    try {
      const response = await courseRequest(`/api/control/${authoring ? "authoring" : "courses"}/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!response.ok) throw await httpError(response);
      if (authoring) setDrafts(previous => previous.filter(draft => draft.workspaceId !== id));
      else setCourses(previous => previous.filter(course => course.dojo !== id));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not delete the course."); }
  }

  const explore = () => { void navigate({ to: "/explore" }); };
  const navigation = dashboardNavigation();

  return (
    <div style={{ height: "100dvh" }}>
      <AppShell {...account} workspace="Dojo" sidebarWidth="18rem" brand={<CourseBrand />}
        user={courseHost ? account.user : setup.user} navigation={navigation} navigationKey={dashboardNavigationKey} active="courses"
        showNews={false} showOnboarding={false}
        onSearch={() => setPaletteOpen(true)} onNavigate={id => { if (id === "explore") explore(); }}>
        <LearningLibrary loading={coursesLoading} error={error ?? undefined} onExplore={explore}
          onNewCourse={() => { void createCourse(); }} newCoursePending={creatingCourse} authoringError={authoringError}
          controls={<>
            {notice && <span role="status" className="text-sm text-(--muted)">{notice}</span>}
            <MenuButton label="Language" value={language} onChange={setLanguage}
              options={[{ value: "all", label: "All languages" }, ...languages.map(value => ({ value, label: value }))]} />
            <MenuButton label="Sort local dojos" value={sortBy} onChange={setSortBy}
              options={[{ value: "recent", label: "Most recent" }, { value: "oldest", label: "Oldest activity" }, { value: "name", label: "Course name" }]} />
          </>}
          courses={visibleCourses.map(course => ({ id: course.dojo, title: course.title, color: courseColor(courseArt(course.dojo, course.appearance)),
            foreground: course.appearance?.foreground, shader: course.appearance?.shader, kicker: course.credit && course.author,
            mark: course.credit ? <CourseCredit compact credit={course.credit} workspace={course.workspaceId} course={course.dojo} /> : course.language,
            href: `/learn/${encodeURIComponent(course.runId!)}`, caption: course.position?.complete ? "Completed" : course.position ? course.position.lessonTitle : humanTitle(course.kata ?? "Not started"),
            // The card is small: a started course shows its lesson name and progress, not its lesson and slide numbers
            detail: course.position ? undefined : course.description,
            progress: course.position ? Math.round(course.position.completedLessons / course.position.totalLessons * 100) : undefined,
            onUpdate: course.canUpdate && !updating ? () => { void updateCourse(course); } : undefined,
            onOpen: () => openCourse(course.dojo), onDelete: updating === course.dojo ? undefined : () => { void deleteCourse(course.dojo); } }))}
          drafts={drafts.map(draft => ({ id: draft.workspaceId, title: draft.name, color: courseColor(courseArt(draft.workspaceId, draft.appearance)), mark: draft.mode,
            caption: "Draft", detail: draft.description || "Open authoring", href: `/authoring/${encodeURIComponent(draft.workspaceId)}`, onDelete: () => { void deleteCourse(draft.workspaceId, true); } }))} />
        {toast}
      </AppShell>
      <DashboardPalette open={paletteOpen} onOpenChange={setPaletteOpen} searchLabel="Search your courses"
        placeholder="Search courses, drafts and documentation…" groups={[
          { id: "courses", label: "Courses", commands: courses.map(course => ({ id: `course:${course.dojo}`, label: course.title, keywords: course.language })) },
          { id: "drafts", label: "Authoring", commands: drafts.map(draft => ({ id: `draft:${draft.workspaceId}`, label: draft.name })) },
        ]} onRun={id => {
          if (id.startsWith("course:")) openCourse(id.slice(7));
          else if (id.startsWith("draft:")) void navigate({ to: "/authoring/$draftId", params: { draftId: id.slice(6) } });
        }} />
    </div>
  );
}

/** A lesson's workspace before its files arrive */
export function LessonLoading({ account, toast, error }: Pick<ReturnType<typeof useAccountMenu>, "account" | "toast"> & { error?: string | null }) {
  const navigate = useNavigate();
  return (
    <div style={{ height: "100dvh" }}><AgentChatWorkspace {...account} workspace="Dojo" sidebarWidth="18rem" brand={<CourseBrand />}
      navigation={[{ id: "lessons", heading: "Lessons", items: [], before: !error && <WorkspaceSkeleton label="Loading lessons" rows={4} /> }]}
      showNews={false} showOnboarding={false} askAssistant={false}
      crumbs={[{ label: "Dashboard", icon: <UIXIcon icon={BackIcon} size={14} />, onClick: () => { void navigate({ to: "/" }); } }]}
      editor={<Editor flush>{error ? <p role="alert" className="p-5 text-sm text-destructive">{error}</p> : <WorkspaceSkeleton />}</Editor>}
      header={<span className="ui-as-chat__route ui-as-chat__speaker"><span className="ui-as-chat__dot" aria-hidden="true" /><b>Sensei</b></span>}
      composer={<Composer tray={false} disabled models={[]} attachments="unavailable" dictation={false} plugins={false}
        agent={{ name: "Coding agent", icon: AiMagicIcon }} placeholder="Ask your Sensei…" />} />{toast}</div>
  );
}

export function LessonPage({ runId, initialLesson, requestedCourseId, requestedLessonId, requestedSessionId, requestedWorkspaceId }: {
  /** The course run the page's address names (`/learn/$runId`) */
  runId: string;
  initialLesson?: LessonSnapshot;
  requestedCourseId?: string;
  requestedLessonId?: string;
  /** A conversation from the URL or a history pick; AgentChat asks for it as the page's default (D29) */
  requestedSessionId?: string;
  requestedWorkspaceId?: string;
}) {
  const navigate = useNavigate();
  const { account, toast } = useAccountMenu();
  const [lesson, setLesson] = useState<LessonSnapshot | null>(initialLesson ?? null);
  const [courses, setCourses] = useState<ActiveCourse[]>([]);
  const [coursesReady, setCoursesReady] = useState(false);
  const [selectedWorkspaceId, setWorkspaceId] = useState("");
  const workspaceId = requestedWorkspaceId ?? selectedWorkspaceId;
  const [code, setCode] = useState(initialLesson?.code ?? "");
  // The editor text a Save or Check is writing to the file, or a Reset is replacing: leaving while it is on its way loses nothing
  const [writing, setWriting] = useState<string | null>(null);
  const [editorHighlight, setEditorHighlight] = useState<(CodeHighlight & { nonce: number }) | undefined>();
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState<"code" | "tests">("code");
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [busy, setBusy] = useState("Loading your dojo…");
  const [error, setError] = useState<string | null>(null);
  const [check, send] = useReducer(checks, { status: "idle", tests: [], cards: [] });
  const [guardNotice, setGuardNotice] = useState<GuardViolation | null>(null);
  // The conversation the page asks AgentChat for: the URL's, or a replacement the server made
  const [session, setSession] = useState(requestedSessionId);
  useEffect(() => { setSession(requestedSessionId); }, [requestedSessionId]);
  const [agentEpoch, setAgentEpoch] = useState(0);
  const chat = useRef<{ send(text: string): void } | null>(null);
  const lessonUrl = useRef("");
  const [opened, setOpened] = useState<HistoryPick>();
  /** A history pick: its address names it, and the chat asks for it at once (with a switch, in the same update: decision 17) */
  const openPick = (id: string) => {
    setSession(id);
    void navigate({ to: "/learn/$runId/{-$lessonId}", params: { runId, lessonId: selectedLessonId || undefined }, search: { session: id } });
  };
  const workspaceAgent = useWorkspaceAgent({ workspaceId: courseHost ? undefined : workspaceId, persona: "sensei", onSwitched: (agentId, pick) => {
    send({ type: "cleared" });
    setAgentEpoch(epoch => epoch + 1);
    if (pick) openPick(pick.id);
    // The lesson's agent is read again; its files and unsaved edits stay as they are
    if (lessonUrl.current) void courseRequest(`${lessonUrl.current}?prepare=false`).then(response => response.ok ? response.json() as Promise<LessonSnapshot> : undefined)
      .then(next => { if (next) setLesson(current => current ? { ...current, harness: next.harness } : current); }, () => {});
  } });
  const undoEditor = useRef<(() => boolean) | null>(null);
  const selectedCourse = courses.find((course) => course.workspaceId === workspaceId && (!requestedCourseId || course.dojo === requestedCourseId));
  const selectedLessonId = requestedLessonId
    ?? selectedCourse?.sessions.find((item) => item.sessionId === requestedSessionId)?.lessonId
    ?? selectedCourse?.kata ?? undefined;
  const dojoId = requestedCourseId ?? selectedCourse?.dojo;
  const apiBase = workspaceId && dojoId && selectedLessonId
    ? lessonApi(workspaceId, dojoId, selectedLessonId)
    : "";
  lessonUrl.current = apiBase;
  const dirty = lesson ? code !== lesson.code : false;
  const codeRef = useRef(code);
  codeRef.current = code;
  const lessonRef = useRef(lesson);
  lessonRef.current = lesson;
  // What leaving the lesson would lose: editor text that is neither in the file nor on its way there
  const unsaved = useRef(false);
  unsaved.current = dirty && code !== writing;
  const queryClient = useQueryClient();
  // Leaving the lesson with unsaved code asks first, whether the learner or Sensei's Move on navigates, and closing the tab gets the
  // browser's prompt. Another conversation of the same lesson keeps the editor, so it passes
  const blocksLeaving = useCallback<ShouldBlockFn>(({ next }) => unsaved.current && !staysOnLesson(next, {
    runId, lessonId: lessonRef.current?.kata ?? "", runLesson: queryClient.getQueryData(runQuery(runId).queryKey)?.kata,
  }), [queryClient, runId]);
  const warnsOnUnload = useCallback(() => unsaved.current, []);
  const leaving = useBlocker({ shouldBlockFn: blocksLeaving, enableBeforeUnload: warnsOnUnload, withResolver: true });
  const highlightCode = useCallback((highlight: CodeHighlight) => {
    setActiveWorkspaceTab("code");
    setEditorHighlight((current) => ({ ...highlight, nonce: (current?.nonce ?? 0) + 1 }));
  }, []);

  // Whether the page has read its lesson yet: a later read of the same lesson is a refetch of its cached snapshot
  const hydrated = useRef(false);
  const hydrate = useCallback((next: LessonSnapshot) => {
    const read = lessonRead(hydrated.current ? { lesson: lessonRef.current, code: codeRef.current } : null, next);
    hydrated.current = true;
    setLesson(next);
    setCode(read.code);
    // A refetch keeps the page's check cards and notices too
    if (read.refetch) return;
    send({ type: "cleared" });
    setGuardNotice(null);
    setBusy("");
    setError(null);
  }, []);

  useEffect(() => {
    courseRequest("/api/control/courses")
      .then(async (response) => {
        if (!response.ok) throw new Error(`Could not load active courses (${response.status})`);
        return response.json() as Promise<ActiveCourse[]>;
      })
      .then((activeCourses) => {
        const stored = window.localStorage.getItem("dojofoo.workspace");
        const selected = activeCourses.find((course) => course.workspaceId === requestedWorkspaceId && (!requestedCourseId || course.dojo === requestedCourseId))
          ?? activeCourses.find((course) => course.sessions.some((item) => item.sessionId === requestedSessionId))
          ?? activeCourses.find((course) => course.workspaceId === stored)
          ?? activeCourses.find((course) => course.selected)
          ?? activeCourses[0];
        setCourses(activeCourses);
        setWorkspaceId(selected?.workspaceId ?? "");
        setCoursesReady(true);
      })
      .catch((cause: Error) => {
        setCoursesReady(true);
        if (!requestedWorkspaceId || !requestedCourseId || !requestedLessonId) setError(cause.message);
      });
  }, [requestedCourseId, requestedLessonId, requestedSessionId, requestedWorkspaceId]);

  useEffect(() => {
    if (!coursesReady || apiBase) return;
    setBusy("");
    setError(current => current ?? (selectedCourse ? "This course has no lesson to continue." : "Course not found."));
  }, [apiBase, coursesReady, selectedCourse]);

  // The learner's read: files, material and results, never a conversation (constraint 2)
  useEffect(() => {
    if (!apiBase) return;
    if (initialLesson && initialLesson.dojo === dojoId && initialLesson.kata === selectedLessonId) {
      hydrate(initialLesson);
      return;
    }
    setLesson(null);
    const controller = new AbortController();
    courseRequest(`${apiBase}?prepare=false`, { signal: controller.signal })
      .then(async (response) => ({ response, body: (await response.json()) as LessonSnapshot | { error: string } | null }))
      .then(({ response, body }) => {
        if (!response.ok) throw new Error(body && "error" in body ? body.error : `Could not load the dojo (${response.status})`);
        if (body && !("error" in body)) {
          if (requestedCourseId && body.dojo !== requestedCourseId) throw new Error("Course not found.");
          if (controller.signal.aborted) return;
          hydrate(body);
        }
      })
      .catch((cause: Error) => {
        if (controller.signal.aborted) return;
        setBusy("");
        setError(cause.message);
      });
    return () => controller.abort();
  }, [apiBase, dojoId, hydrate, initialLesson, requestedCourseId, selectedLessonId]);

  /** The file as the server has it now: after a guard restore, the editor shows it unless the learner has unsaved changes */
  const restoredFile = useCallback(async () => {
    const current = lessonRef.current;
    if (!apiBase || !current) return;
    const response = await courseRequest(`${apiBase}/files/${encodeURIComponent(current.fileId)}`).then(assertResponse);
    const file = await response.json() as { attributes: { content: string } };
    setLesson(previous => previous ? { ...previous, code: file.attributes.content, result: null } : previous);
    setCode(file.attributes.content);
  }, [apiBase]);

  // The lesson page's socket (D19): its presence, the Check, the check cards, guard notices, replacements and navigation
  function onPageMessage(message: PageSocketMessage) {
    const params = (message.params ?? {}) as Partial<LessonCheckEvent> & { test?: TestReport["tests"][number]; observationId?: string; state?: CheckReportState;
      to?: string; lessonId?: string; courseId?: string; checkId?: string | number };
    if (message.method === "lesson.check.started") {
      send({ type: "started", checkId: params.checkId });
    } else if (message.method === "lesson.check.test" && params.test) {
      send({ type: "test", checkId: params.checkId, test: params.test });
    } else if (message.method === "lesson.check.completed" && params.observation) {
      const observation = params.observation;
      const before = lessonRef.current;
      if (observation.report.complete && before && workspaceId && !before.result?.complete && before.state !== "completed") {
        emitLessonEvent({ type: "lesson.completed", workspace: workspaceId, course: before.dojo, lesson: before.kata, mode: "kata" });
        if (before.lessons.every(item => item.name === before.kata || item.state === "completed")) emitLessonEvent({ type: "course.completed", workspace: workspaceId, course: before.dojo, lesson: before.kata, mode: "kata" });
      }
      setLesson(current => {
        if (!current) return current;
        const result = observation.report;
        if (!result.complete || current.state === "completed") return { ...current, result };
        const lessons = current.lessons.map(item => item.name === current.kata ? { ...item, state: "completed" } : item);
        return { ...current, result, state: "completed", lessons };
      });
      send({ type: "completed", checkId: params.checkId, observation });
    } else if (message.method === "lesson.check.failed") {
      // The own check's error answer follows and says why
      send({ type: "failed", checkId: params.checkId });
    } else if (message.method === "lesson.check.report" && params.observationId && params.state) {
      send({ type: "report", observationId: params.observationId, state: params.state });
    } else if (message.method === "guard.violation") {
      setGuardNotice(params as unknown as GuardViolation);
      if (codeRef.current === lessonRef.current?.code) void restoredFile().catch(cause => setError(cause instanceof Error ? cause.message : String(cause)));
      else setLesson(current => current ? { ...current, result: null } : current);
    } else if (message.method === "session.replaced" && params.to) {
      setSession(params.to);
    } else if (message.method === "lesson.navigated" && params.lessonId) {
      void viewLesson(params.lessonId, params.courseId);
    } else {
      send({ type: "ended", id: message.id });
      if (message.error?.message) setError(message.error.message);
    }
  }
  const socket = usePageSocket({ workspace: workspaceId, course: dojoId, lesson: selectedLessonId }, onPageMessage, () => {
    // A check the socket closed under can't answer; the learner can press Check again
    if (check.status !== "own") return;
    send({ type: "ended", id: check.id });
    setError("The lesson connection closed before the check finished. Press Check again.");
  });

  async function runCheck() {
    if (check.status === "own") return;
    const id = crypto.randomUUID();
    send({ type: "check", id });
    setActiveWorkspaceTab("tests");
    try {
      if (!apiBase || !lesson) throw new Error("No lesson is available");
      setWriting(code);
      await courseRequest(`${apiBase}/files/${encodeURIComponent(lesson.fileId)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: code }),
      }).then(assertResponse);
      setLesson(current => current ? { ...current, code } : current);
      if (courseHost) {
        // Hosted lessons have a different conversation. Use the same check and observation without contacting a local agent.
        send({ type: "started", checkId: id });
        const response = await courseRequest(apiBase + "/checks?report=manual", { method: "POST" }).then(assertResponse);
        const { data } = await response.json() as { data: { meta: LessonCheckEvent } };
        if (lessonUrl.current !== apiBase) return;
        onPageMessage({ method: "lesson.check.completed", params: { checkId: id, observation: data.meta.observation } });
        return;
      }
      const current = socket.current;
      if (!current || current.readyState !== WebSocket.OPEN) throw new Error("The lesson connection is not ready yet");
      current.send(JSON.stringify({
        jsonrpc: "2.0",
        id,
        method: "lesson.check",
        params: { courseId: dojoId, lessonId: selectedLessonId },
      } satisfies JsonRpcRequest));
    } catch (cause) {
      send({ type: "ended", id });
      setError(cause instanceof Error ? cause.message : String(cause));
      setBusy("");
    } finally {
      setWriting(current => current === code ? null : current);
    }
  }

  async function reset() {
    try {
      if (!apiBase || !lesson) throw new Error("No lesson is available");
      // The learner chose to discard the editor's text
      setWriting(code);
      await courseRequest(`${apiBase}/files/${encodeURIComponent(lesson.fileId)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: lesson.starterCode }),
      }).then(assertResponse);
      setCode(lesson.starterCode);
      setLesson(current => current ? { ...current, code: lesson.starterCode, result: null } : current);
      setError(null);
      setActiveWorkspaceTab("code");
      setResetDialogOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setBusy("");
    } finally {
      setWriting(current => current === code ? null : current);
    }
  }

  async function viewLesson(name: string, courseId?: string) {
    const targetCourseId = courseId ?? lesson?.dojo ?? dojoId;
    if (!targetCourseId) return setError("Course not found");
    // The page's own run for its course, which a second installation of the course id doesn't hide (decision 22); another course's from the list
    const targetRunId = targetCourseId === (lesson?.dojo ?? dojoId) ? runId
      : courses.find(course => course.dojo === targetCourseId && course.workspaceId === workspaceId)?.runId;
    if (!targetRunId) return setError("Course not found");
    setActiveWorkspaceTab("code");
    await navigate({ to: "/learn/$runId/{-$lessonId}", params: { runId: targetRunId, lessonId: name } });
  }

  /** "Make this my current course" (D30): the CLI's current course becomes this one, then the page reads its snapshot again */
  async function makeCurrentCourse() {
    if (!workspaceId || !dojoId) return;
    const response = await courseRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/courses/${encodeURIComponent(dojoId)}/current`, { method: "POST" });
    if (!response.ok) throw await httpError(response);
    const next = await courseRequest(`${apiBase}?prepare=false`).then(answer => answer.ok ? answer.json() as Promise<LessonSnapshot> : undefined);
    // The editor keeps its text: only the snapshot is read again
    if (next) setLesson(next);
  }

  /** D25's fallback: once the checks pass, the learner can open the next lesson without Sensei's question */
  async function openNextLesson() {
    if (!apiBase) return;
    setBusy("Opening the next lesson…");
    try {
      const response = await courseRequest(`${apiBase}/progressions`, { method: "POST" });
      const body = await response.json() as LessonSnapshot | { error: string };
      if (!response.ok || "error" in body) throw new Error("error" in body ? body.error : `Could not open the next lesson (${response.status})`);
      setBusy("");
      await viewLesson(body.kata, body.dojo);
    } catch (cause) {
      setBusy("");
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  const save = useCallback(async (nextCode = code) => {
    if (!lesson?.isCurrent) return false;
    if (nextCode === lesson.code) return true;
    setWriting(nextCode);
    try {
      if (!apiBase) throw new Error("No lesson is available");
      await courseRequest(`${apiBase}/files/${encodeURIComponent(lesson.fileId)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: nextCode }),
      }).then(assertResponse);
      if (lessonUrl.current !== apiBase) return false;
      setLesson(current => current ? { ...current, code: nextCode, result: null } : current);
      setError(null);
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      return false;
    } finally {
      setWriting(current => current === nextCode ? null : current);
    }
  }, [apiBase, code, lesson]);

  const checked = useCallback(() => {
    if (workspaceId && dojoId && selectedLessonId)
      void queryClient.invalidateQueries({ queryKey: lessonQuery(workspaceId, dojoId, selectedLessonId).queryKey });
  }, [workspaceId, dojoId, selectedLessonId, queryClient]);

  useEffect(() => {
    const onSave = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !lesson?.isCurrent || event.key.toLowerCase() !== "s" || (!event.metaKey && !event.ctrlKey)) return;
      event.preventDefault();
      void save();
    };
    window.addEventListener("keydown", onSave);
    return () => window.removeEventListener("keydown", onSave);
  }, [lesson?.isCurrent, save]);

  const hostEvents = useMemo<AnchoredChatEvent[]>(() => check.cards.map(card => ({
    afterMessageId: null,
    message: {
      id: `host-check:${card.observationId}`,
      role: "assistant",
      parts: [
        { type: "tool-call", id: `check:${card.observationId}`, name: "dojo_lesson_verify", arguments: "{}", input: {}, state: "complete", output: card.report },
        ...(card.state && card.state !== "seen" ? [{ type: "text" as const, content: checkCardLabel(card.state) }] : []),
      ],
    } as UIMessage,
  })), [check.cards]);

  if (!lesson) return <LessonLoading account={account} toast={toast} error={error} />;

  const lessonIndex = lesson.lessons.findIndex(item => item.name === lesson.kata);
  const nextLessonAvailable = lesson.isCurrent && Boolean(lesson.result?.complete || lesson.state === "completed") && lessonIndex >= 0 && lessonIndex < lesson.lessons.length - 1;
  const navigation: ShellSection[] = [
    { id: "lessons", heading: "Lessons", layout: "lessons", before: <div className="lj-course"><CourseCard
      course={{ title: lesson.course?.title ?? "Course", version: lesson.course?.version, author: lesson.course?.author,
        repo: lesson.course?.repository, language: lesson.course?.language, lessons: lesson.course?.lessons ?? lesson.lessons.length, art: courseArt(lesson.dojo, lesson.course?.appearance), shader: lesson.course?.appearance?.shader }}
      enrolled={{ version: lesson.course?.version, progress: Math.round(lesson.lessons.filter(item => item.state === "completed").length / lesson.lessons.length * 100), value: lesson.title }} />
    </div>, items: lesson.lessons.map((item, index) => ({
      id: `lesson:${item.name}`, label: item.title, marker: String(index + 1).padStart(2, "0"),
      state: item.state === "completed" ? "done" : item.isCurrent ? "active" : "locked",
    })) },
  ];
  if ((lesson.course?.chapters?.length ?? 0) > 1) {
    const rows = navigation[0]!.items;
    navigation[0]!.heading = "Chapters";
    navigation[0]!.items = lesson.course!.chapters!.map((chapter, index) => ({
      id: `chapter:${chapter.id}`, label: chapter.title, marker: String(index + 1).padStart(2, "0"),
      children: rows.filter(row => (lesson.lessons.find(item => row.id === `lesson:${item.name}`)?.chapter?.id ?? "default") === chapter.id).map((row, index) => ({ ...row, marker: String(index + 1).padStart(2, "0") })),
    }));
  }
  return <div style={{ height: "100dvh" }}><AgentChatWorkspace {...account} brand={<CourseBrand />}
    workspace="Dojo" showNews={false} showOnboarding={false} sidebarWidth="18rem"
    navigation={navigation} navigationKey={`${workspaceId}:${lesson.dojo}`} active={`lesson:${lesson.kata}`} navigationTransition={false}
    onNavigate={id => { if (id.startsWith("lesson:")) void viewLesson(id.slice(7)); }}
    crumbs={[{ label: "Dashboard", icon: <UIXIcon icon={BackIcon} size={14} />, onClick: () => { void navigate({ to: "/" }); } }, { label: lesson.course?.name ?? humanTitle(lesson.dojo) }, { label: lesson.title }]}
    commands={[
      ...mentorCommands(),
      { id: "lessons", label: "Lessons", commands: lesson.lessons.filter(item => item.state === "completed" || item.isCurrent).map(item => ({ id: `lesson:${item.name}`, label: item.title })) },
      { id: "files", label: "Lesson workspace", commands: [{ id: "view:code", label: lesson.filePath }, { id: "view:tests", label: "Test results" }] },
    ]}
    askAssistant={!courseHost} onCommand={(id, query) => {
      if (id === "host:inspect") courseHost?.inspect();
      else if (id === "view:code") setActiveWorkspaceTab("code");
      else if (id === "view:tests") setActiveWorkspaceTab("tests");
      else if (id.startsWith("lesson:")) void viewLesson(id.slice(7));
      else if (id === "ask" && query?.trim()) chat.current?.send(query.trim());
    }}
    editor={<div className="h-full w-full" data-testid="lesson-workspace">
              <Editor className="h-full" flush tabs={
                <LessonTabs file={fileName(lesson.filePath)} dirty={dirty} report={lesson.result}
                  active={activeWorkspaceTab} onSelect={setActiveWorkspaceTab} />} actions={lesson.isCurrent || busy ? <>
                {busy && <span className="ml-auto self-center px-3 text-xs text-muted-foreground">{busy}</span>}
                {lesson.isCurrent && (
                  <div aria-label="Lesson actions" className={`${busy ? "" : "ml-auto"} flex shrink-0 items-center gap-1 px-1`} role="toolbar">
                    <UIXButton size="sm" variant="ghost"
                      icon={<RotateCcw className="size-3.5" />}
                      disabled={Boolean(busy)}
                      onClick={() => setResetDialogOpen(true)}
                      type="button"
                    >
                      Reset
                    </UIXButton>
                    <UIXButton size="sm" variant="ghost"
                      icon={<Undo2 className="size-3.5" />}
                      aria-keyshortcuts="Control+Z Meta+Z"
                      disabled={Boolean(busy)}
                      onClick={() => undoEditor.current?.()}
                      type="button"
                    >
                      Undo
                    </UIXButton>
                    <UIXButton size="sm" variant="ghost"
                      icon={<SaveIcon className="size-3.5" />}
                      aria-keyshortcuts="Control+S Meta+S"
                      disabled={!dirty || Boolean(busy)}
                      onClick={() => void save()}
                      type="button"
                    >
                      Save
                    </UIXButton>
                    <UIXButton size="sm"
                      disabled={Boolean(busy) || check.status === "own"}
                      onClick={() => void runCheck()}
                      type="button"
                    >
                      Check
                    </UIXButton>
                    {nextLessonAvailable && <UIXButton size="sm" variant="secondary" disabled={Boolean(busy)} onClick={() => void openNextLesson()} type="button">
                      Open next lesson
                    </UIXButton>}
                  </div>
                )}
              </> : undefined}>
              <Dialog open={resetDialogOpen} onOpenChange={setResetDialogOpen}>
                <DialogContent className="ui-as" style={{ borderRadius: "var(--box-radius)", background: "var(--surface-5)", boxShadow: "var(--shadow-5)" }}>
                  <DialogHeader>
                    <DialogTitle>Reset this lesson?</DialogTitle>
                    <DialogDescription>
                      Restore the original scaffold. Your current solution will be discarded.
                    </DialogDescription>
                  </DialogHeader>
                  <DialogFooter>
                    <DialogClose render={<UIXButton variant="ghost">Cancel</UIXButton>} />
                    <UIXButton disabled={Boolean(busy)} onClick={() => void reset()}>
                      Reset lesson
                    </UIXButton>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
              <Dialog open={leaving.status === "blocked"} onOpenChange={open => { if (!open) leaving.reset?.(); }}>
                <DialogContent className="ui-as" style={{ borderRadius: "var(--box-radius)", background: "var(--surface-5)", boxShadow: "var(--shadow-5)" }}>
                  <DialogHeader>
                    <DialogTitle>Leave this lesson?</DialogTitle>
                    <DialogDescription>
                      Your unsaved changes to {fileName(lesson.filePath)} will be discarded.
                    </DialogDescription>
                  </DialogHeader>
                  <DialogFooter>
                    <DialogClose render={<UIXButton variant="ghost">Cancel</UIXButton>} />
                    <UIXButton onClick={() => leaving.proceed?.()}>
                      Leave lesson
                    </UIXButton>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
              {guardNotice && <div role="status" data-testid="guard-notice" className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] bg-[var(--surface-3)] px-3 py-2 text-sm">
                <span>The file changed while Sensei was working. Dojofoo restored the version from before Sensei's turn.{guardNotice.quarantined ? ` The other version is at ${guardNotice.quarantined}.` : ""}</span>
                {dirty && <UIXButton size="sm" variant="secondary" type="button" onClick={() => { void restoredFile().catch(cause => setError(cause instanceof Error ? cause.message : String(cause))); }}>Use the restored file</UIXButton>}
                <UIXButton size="sm" variant="ghost" type="button" onClick={() => setGuardNotice(null)}>Dismiss</UIXButton>
              </div>}
              <div className="h-full min-h-0 overflow-hidden" data-testid="lesson-canvas">
                <div className="h-full" hidden={activeWorkspaceTab !== "code"} id="code-panel" role="tabpanel">
                  <ClientOnly fallback={<div className="h-full animate-pulse bg-[var(--ui-ed-surface)]" />}>
                    <Suspense fallback={<WorkspaceSkeleton label="Loading editor" />}>
                      <CodeEditor
                        code={code}
                        coverage={true}
                        failedLines={failureLines(lesson.result, lesson.filePath)}
                        filePath={lesson.filePath}
                        language={lesson.language}
                        highlight={editorHighlight}
                        lineHits={lesson.result?.coverage?.lineHits}
                        key={lesson.kata}
                        onChange={setCode}
                        onSave={(value) => void save(value)}
                        onUndoReady={(undo) => { undoEditor.current = undo; }}
                        readOnly={!lesson.isCurrent}
                        lessonApiBase={apiBase} request={courseRequest}
                      />
                    </Suspense>
                  </ClientOnly>
                </div>
                <div className="h-full overflow-auto" hidden={activeWorkspaceTab !== "tests"} id="tests-panel" role="tabpanel">
                  <LessonTestResults report={lesson.result} running={check.status !== "idle"} tests={check.tests}
                    filePath={lesson.filePath} onReveal={({ line }) => highlightCode({ from: line, to: line })} />
                </div>
              </div>
              </Editor>
            </div>}
    details={<div data-testid="lesson-pane">
      <LessonMaterial lesson={lesson} workspaceId={workspaceId} />
      {/* The only web write of currentDojo (D30); a snapshot without the field (an older server) shows nothing */}
      {lesson.courseCurrent === false && <UIXButton className="mt-4" size="sm" variant="secondary" type="button" disabled={Boolean(busy)}
        onClick={() => { void makeCurrentCourse().catch(cause => setError(cause instanceof Error ? cause.message : String(cause))); }}>Make this my current course</UIXButton>}
      {error && <p role="alert" className="mt-4 text-sm text-[var(--destructive)]">{error}</p>}
    </div>}
    header={<span className="ui-as-chat__route ui-as-chat__speaker"><span className="ui-as-chat__dot" aria-hidden="true" /><b>Sensei</b>
      {!courseHost && <ConversationHistory workspaceId={workspaceId} persona="sensei" page={{ course: lesson.dojo, lesson: lesson.kata }} current={opened?.id} agents={workspaceAgent.list}
        onPick={pick => { if (pick.agent !== workspaceAgent.selected) workspaceAgent.request(pick.agent, { id: pick.id, readOnly: false }); else openPick(pick.id); }} />}
      <span className="ui-as-chat__speaker-note">Teaches this lesson</span></span>}
    conversation={courseHost ? <courseHost.Mentor key={runId + lesson.kata} run={runId} lesson={lesson.kata}
      kata={{ beforeSend: dirty ? save : undefined, checked, passed: !dirty && !!lesson.result?.complete,
        next: nextLessonAvailable && !busy ? openNextLesson : undefined }} /> : <div data-testid="chat-pane" className="contents" data-host-event-count={hostEvents.length}>
      <AgentChat key={`${workspaceId}:${lesson.dojo}:${lesson.kata}:${agentEpoch}`} embedded workspaceId={workspaceId} persona="sensei"
        page={{ course: lesson.dojo, lesson: lesson.kata }} sessionId={session}
        onSessionDropped={() => { void navigate({ to: "/learn/$runId/{-$lessonId}", params: { runId, lessonId: lesson.kata }, search: {}, replace: true }); }} onOpened={setOpened}
        onSwitchRequest={agentId => { if (opened) workspaceAgent.request(agentId, { id: opened.id, readOnly: false }); }} hostEvents={hostEvents} fragments={lesson.fragments} onHighlight={highlightCode}
        controls={chat} agents={workspaceAgent.agents} onAgentChange={workspaceAgent.request} agentChanging={workspaceAgent.switching} />
      {workspaceAgent.notice}
      {workspaceAgent.dialog}
    </div>} />{toast}</div>;

}

/** The check card's label (D16): held and sent wait for Sensei. A seen report has none, as Sensei's dojo_lesson_verify call
    in the chat shows it */
function checkCardLabel(state: Exclude<CheckReportState, "seen">): string {
  if (state === "dropped") return "Sensei hasn't seen this; press Check again or ask";
  return "Sensei will see this after it finishes";
}

/** Whether a navigation keeps the lesson page: its run's address for the same lesson, whichever conversation it names.
 *  `runLesson` is the lesson the run's address without a lesson opens. */
function staysOnLesson(next: { routeId: string; params: object }, page: { runId: string; lessonId: string; runLesson?: string | null }): boolean {
  if (next.routeId !== "/learn/$runId/{-$lessonId}") return false;
  const params = next.params as { runId?: string; lessonId?: string };
  return params.runId === page.runId && (params.lessonId ?? page.runLesson) === page.lessonId;
}

/** A read of the page's lesson. `shown` is the lesson the page has read and the editor's text, none before the first read; reading the
 *  same lesson again (its cached snapshot refetched) is a refetch, which keeps text the learner hasn't saved. */
function lessonRead(shown: { lesson: LessonSnapshot | null; code: string } | null, next: LessonSnapshot): { refetch: boolean; code: string } {
  const lesson = shown?.lesson;
  if (!shown || !lesson || lesson.dojo !== next.dojo || lesson.kata !== next.kata) return { refetch: false, code: next.code };
  return { refetch: true, code: shown.code !== lesson.code ? shown.code : next.code };
}

function middleEllipsis(value: string, visibleCharacters = 22): string {
  if (value.length <= visibleCharacters) return value;
  const startLength = Math.ceil(visibleCharacters / 2);
  const endLength = Math.floor(visibleCharacters / 2);
  return `${value.slice(0, startLength)}…${value.slice(-endLength)}`;
}


function LessonMaterial({ lesson, workspaceId }: { lesson: LessonSnapshot; workspaceId: string }) {
  const basePath = lesson.briefingBasePath ?? null;
  const resources = useMemo(() => lessonResources(lesson.briefing, basePath, workspaceId), [lesson.briefing, basePath, workspaceId]);
  const body = (content: string) => content.replace(/^# [^\n]+\n+/, "");
  const chapterFirst = lesson.lessons.find(item => (item.chapter?.id ?? "default") === lesson.chapter?.id)?.name === lesson.kata;
  const overview = (title: string, intro: NonNullable<LessonSnapshot["intro"]>) => <LessonBrief title={title}>
    <CourseContent basePath={intro.path.includes("/") ? intro.path.slice(0, intro.path.lastIndexOf("/")) : null} workspaceId={workspaceId} courseId={lesson.dojo} diagrams={false}>{body(intro.content)}</CourseContent>
  </LessonBrief>;
  return <>
    {lesson.lessons[0]?.name === lesson.kata && lesson.course?.intro && overview(lesson.course.title ?? lesson.course.name, lesson.course.intro)}
    {chapterFirst && lesson.chapter?.intro && overview(lesson.chapter.title, lesson.chapter.intro)}
    <LessonBrief title={lesson.title} resources={resources}>
      <CourseContent basePath={basePath} workspaceId={workspaceId} courseId={lesson.dojo} diagrams={false}>{lesson.intro ? body(lesson.briefing) : lesson.briefing}</CourseContent>
    </LessonBrief>
  </>;

}

function LiveCheckSummary({ tests }: { tests: TestReport["tests"] }) {
  const lines = tests.map((test) => `${test.status === "passed" ? "✓" : test.status === "failed" ? "×" : "-"} ${test.name}`);
  return <TerminalOutput label="Running lesson checks" status="running" lines={lines} />;
}

function humanTitle(value: string): string {
  return value.replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function fileName(path: string): string {
  return path.split("/").at(-1) ?? path;
}
