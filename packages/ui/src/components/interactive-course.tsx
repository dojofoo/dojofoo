import { useCourses, CourseBrand, CourseMentor } from "@/components/course-host";
import { courseEvalsEnabled } from "@/lib/course-evals";
import { AiMagicIcon } from "@dojofoo/uix/icons";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { AgentChatWorkspace } from "@dojofoo/uix/containers/learning-workspace";
import { Button as UIXButton } from "@dojofoo/uix/components/button";
import { Icon } from "@dojofoo/uix/components/app-shell";
import { WorkspaceSkeleton } from "@dojofoo/uix/components/workspace-skeleton";
import { Composer } from "@dojofoo/uix/containers/assistant-home";
import { InteractiveLesson } from "@dojofoo/uix/components/interactive-lesson";
import { SlideDeck } from "@dojofoo/uix/components/slide-deck";
import { LessonBrief } from "@dojofoo/uix/components/lesson-brief";
import { courseAssetUrl } from "@/lib/course-asset-url";
import { CourseCard, courseColor } from "@dojofoo/uix/components/course-card";
import { courseArt } from "@/lib/course-color";
import { BackIcon } from "@dojofoo/uix/icons";
import { CourseContent } from "./course-content";
import { courseSettingsTabs } from "./course-settings";
import { PracticeMap } from "./practice-map";
import type { PracticeMap as Measurements } from "@/server/interactive/course-run";
import { CourseCredit } from "./course-credit";
import { AgentChat } from "./agent-chat";
import { ConversationHistory, type HistoryPick } from "./conversation-history";
import { useAccountMenu } from "@/hooks/use-account-menu";
import { useWorkspaceAgent } from "@/hooks/use-workspace-agent";
import { usePageSocket } from "@/hooks/use-page-socket";
import { lessonResources } from "@/lib/lesson-resources";
import type { InteractiveSnapshot } from "@/server/interactive/service";
import { emitLessonEvent } from "@/lib/lesson-events";
import { useQueryClient } from "@tanstack/react-query";
import { interactiveQuery } from "@/lib/learn-queries";
import { ChapterProvider, Slides } from "@dojofoo/components";
import { SlideCourseReview } from "./slide-course-review";
import { MdxCourseMaterial } from "./mdx-course-material";
import { MdxCourseReview } from "./mdx-course-review";
import { AskUserQuestions } from "./ui/ask-user-questions";
import { runViewTransition } from "@dojofoo/uix/lib/view-transition";

const chapterIdentity = (snapshot: InteractiveSnapshot | null) => snapshot?.structure?.course.children.find(chapter =>
  chapter.id === snapshot.structure?.current.id || chapter.children.some(entry => entry.id === snapshot.structure?.lesson?.id))?.id;

function api(workspace: string, course?: string, path = "") {
  return workspace && course ? `/api/workspaces/${encodeURIComponent(workspace)}/courses/${encodeURIComponent(course)}/interactive${path}` : "/api/unavailable";
}

const json = (value: unknown, method = "POST"): RequestInit => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(value) });

export function InteractiveCourse({ runId, workspace: requestedWorkspace, course: requestedCourse, initialLesson, requestedSession }: {
  /** The course run the page's address names (`/learn/$runId`) */
  runId: string;
  workspace: string; course: string; initialLesson?: InteractiveSnapshot;
  /** The conversation `?session=` asks for (a history pick) */
  requestedSession?: string;
}) {
  const { request: courseRequest, asset, host: courseHost, mentorCommands, runHostCommand } = useCourses();
  async function read<T>(url: string, init?: RequestInit): Promise<T> {
    const response = await courseRequest(url, init);
    const body = await response.json();
    if (!response.ok || body?.error) throw new Error(body?.error ?? `Request failed (${response.status})`);
    return body as T;
  }
  const navigate = useNavigate();
  const { account, toast } = useAccountMenu();
  const [lesson, setLesson] = useState<InteractiveSnapshot | null>(initialLesson ?? null);
  // The answers and slide moves made here are the course's latest snapshot, so opening the course again starts from them
  const queryClient = useQueryClient();
  const settle = (next: InteractiveSnapshot) => {
    const commit = () => { setLesson(next); queryClient.setQueryData(interactiveQuery(requestedWorkspace, next.dojo).queryKey, next); };
    if (lesson?.structure && !lesson.structure.state.assignment?.resume && !next.structure?.state.assignment?.resume &&
        chapterIdentity(lesson) !== chapterIdentity(next)) {
      const chapters = lesson.structure.course.children;
      const forward = chapters.findIndex(chapter => chapter.id === chapterIdentity(next)) > chapters.findIndex(chapter => chapter.id === chapterIdentity(lesson));
      runViewTransition(commit, "ui-navigation", forward ? "ui-forward" : "ui-back");
    }
    else commit();
  };
  const [workspace, setWorkspace] = useState(requestedWorkspace);
  const [answer, setAnswer] = useState("");
  const [stepBusy, setStepBusy] = useState(false);
  const stepRequest = useRef<AbortController | null>(null);
  const [error, setError] = useState<string>();
  // Ask Sensei from the material sends through the chat
  const chat = useRef<{ send(text: string): void } | null>(null);
  // A switched agent opens its own default conversation
  const [agentEpoch, setAgentEpoch] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    stepRequest.current = controller;
    const selected = requestedWorkspace;
    setWorkspace(selected);
    setLesson(initialLesson ?? null);
    setAnswer("");
    setStepBusy(false);
    setError(undefined);
    const url = api(selected, requestedCourse);
    if (!initialLesson) void read<InteractiveSnapshot>(url)
      .then(value => { if (!cancelled) { setLesson(value); if (value.workspaceId) setWorkspace(value.workspaceId); } })
      .catch(cause => { if (!cancelled) setError(cause.message); });
    return () => { cancelled = true; controller.abort(); };
  }, [requestedCourse, requestedWorkspace]);
  // The router can refresh the course after the page shows (a hovered link's preload); the conversation stays
  useEffect(() => { if (initialLesson) setLesson(initialLesson); }, [initialLesson]);
  useEffect(() => {
    if (courseEvalsEnabled && initialLesson?.format === "mdx-slides") void courseRequest(api(requestedWorkspace, requestedCourse, "/review/resume"), { method: "POST" }).catch(() => {});
  }, [requestedWorkspace, requestedCourse]);

  const activeSection = lesson?.structure?.current.id;
  const activeView = lesson?.structure?.state.view;
  useEffect(() => {
    if (!activeSection) return;
    let active = true;
    void read<InteractiveSnapshot>(api(workspace, requestedCourse, "/activation"), json({}))
      .then(next => { if (active) settle(next); })
      .catch(cause => { if (active) setError(cause.message); });
    return () => { active = false; };
  }, [workspace, requestedCourse, activeSection, activeView]);

  async function sectionRequest(path: string, method = "POST", value: unknown = {}) {
    if (stepBusy) return;
    setStepBusy(true); setError(undefined);
    try { settle(await read<InteractiveSnapshot>(api(workspace, requestedCourse, path), json(value, method))); }
    catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setStepBusy(false); }
  }

  async function updateStep(action: "answer" | "next" | "complete", submittedAnswer = answer) {
    if (!lesson?.current || stepBusy) {
      if (action === "complete") throw new Error("Wait for the current navigation to finish.");
      return;
    }
    const signal = stepRequest.current?.signal;
    setStepBusy(true);
    setError(undefined);
    const path = action === "answer" ? api(workspace, lesson.dojo, "/answer")
      : action === "complete" ? api(workspace, lesson.dojo, `/chapters/${encodeURIComponent(lesson.lessonId)}/completion`)
      : `/api/workspaces/${encodeURIComponent(workspace)}/courses/${encodeURIComponent(lesson.dojo)}/lessons/${encodeURIComponent(lesson.current.id)}/progressions`;
    try {
      const next = await read<InteractiveSnapshot>(path, { ...json(action === "answer" ? { answer: submittedAnswer } : {}), signal });
      if (!signal?.aborted) {
        settle(next); setAnswer("");
        for (const finished of next.lessons.filter((item, index) => item.state === "done" && lesson.lessons[index]?.state !== "done")) {
          emitLessonEvent({ type: next.format === "mdx-slides" ? "chapter.completed" : "lesson.completed", workspace, course: next.dojo, lesson: finished.id, mode: "interactive" });
        }
        if (next.complete && !lesson.complete) emitLessonEvent({ type: "course.completed", workspace, course: next.dojo, lesson: next.lessonId, mode: "interactive" });
      }
    } catch (cause) {
      if (!signal?.aborted && action !== "complete") setError(cause instanceof Error ? cause.message : String(cause));
      if (action === "complete") throw cause;
    } finally { if (!signal?.aborted) setStepBusy(false); }
  }

  async function selectMaterial(selection: { lessonId?: string; slideId?: string }) {
    if (!lesson || stepBusy) return;
    setStepBusy(true); setError(undefined);
    try {
      const next = await read<InteractiveSnapshot>(api(workspace, lesson.dojo, "/material"), json(selection, "PUT"));
      settle(next); setAnswer("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setStepBusy(false); }
  }

  // The conversation the chat asks for: the URL's (a link or a history pick), or one the server replaced it with
  const [session, setSession] = useState(requestedSession);
  useEffect(() => { setSession(requestedSession); }, [requestedSession]);
  const [opened, setOpened] = useState<HistoryPick>();
  const [map, setMap] = useState<Measurements>();
  useEffect(() => { setMap(undefined); }, [workspace, requestedCourse, opened?.id]);
  /** A history pick: its address names it, and the chat asks for it at once (with a switch, in the same update: decision 17) */
  const openPick = (id: string) => {
    setSession(id);
    void navigate({ to: "/learn/$runId/{-$lessonId}", params: { runId }, search: { session: id } });
  };
  const workspaceAgent = useWorkspaceAgent({ workspaceId: workspace, persona: "sensei", onSwitched: (_agentId, pick) => {
    setAgentEpoch(epoch => epoch + 1);
    if (pick) openPick(pick.id);
  } });
  // The course page's socket is its presence (D19); a conversation the server replaced opens in place of the requested one
  usePageSocket({ workspace, course: lesson?.dojo }, message => {
    const to = (message.params as { to?: unknown } | undefined)?.to;
    if (message.method === "session.replaced" && typeof to === "string") setSession(to);
    if (message.method === "practice.map") {
      const request = message.params as { sessionId: string; map: Measurements };
      if (request.sessionId === opened?.id) setMap(request.map);
    }
    if (message.method === "course.updated") void read<InteractiveSnapshot>(api(workspace, requestedCourse)).then(settle).catch(cause => setError(cause.message));
  });

  /** "Make this my current course" (D30): the CLI's current course becomes this one, then the page reads its snapshot again */
  async function makeCurrentCourse() {
    if (!lesson) return;
    const response = await courseRequest(`/api/workspaces/${encodeURIComponent(workspace)}/courses/${encodeURIComponent(lesson.dojo)}/current`, { method: "POST" });
    if (!response.ok) throw new Error(`The course could not be made current (${response.status}).`);
    setLesson(await read<InteractiveSnapshot>(api(workspace, lesson.dojo)));
  }
  // A snapshot without the field (an older server) shows nothing
  const currentCourseControl = lesson?.courseCurrent === false ? <UIXButton className="mt-4" size="sm" variant="secondary" type="button" disabled={stepBusy}
    onClick={() => { void makeCurrentCourse().catch(cause => setError(cause instanceof Error ? cause.message : String(cause))); }}>Make this my current course</UIXButton> : null;

  const brand = <CourseBrand />;
  const shell = { ...account, workspace: "Dojo", brand, sidebarWidth: "18rem", showNews: false, showOnboarding: false };
  if (!lesson) return <div style={{ height: "100dvh" }}><AgentChatWorkspace {...shell}
    navigation={[{ id: "course", heading: "Lessons", items: [], before: !error && <WorkspaceSkeleton label="Loading lessons" rows={4} /> }]}
    crumbs={[{ label: "Dashboard", icon: <Icon icon={BackIcon} size={14} />, onClick: () => { void navigate({ to: "/" }); } }]}
    contentKind="material" askAssistant={false}
    editor={error ? <p role="alert" className="p-5 text-sm text-destructive">{error}</p> : <WorkspaceSkeleton />}
    header={<span className="ui-as-chat__route ui-as-chat__speaker"><span className="ui-as-chat__dot" aria-hidden="true" /><b>Sensei</b></span>}
    composer={<Composer tray={false} disabled models={[]} attachments="unavailable" dictation={false} plugins={false}
      agent={{ name: "Coding agent", icon: AiMagicIcon }} placeholder="Ask your Sensei…" />} />{toast}</div>;

  const current = lesson.current;
  const material = current?.type === "present" ? current.content : current?.type === "question" ? current.prompt : "";
  const basePath = current?.type === "present" ? current.contentBase : current?.type === "question" ? current.promptBase : null;
  const resources = [...new Map(lesson.references.flatMap(reference => lessonResources(reference.source, reference.basePath, workspace, lesson.dojo, asset)).map(resource => [resource.href, resource])).values()];
  const isMdx = lesson.format === "mdx-slides";
  const structured = lesson.structure;
  const hasDescription = structured?.state.view !== "introduction" && (structured?.lesson?.challenges || (structured?.lesson ?? structured?.current)?.document.some(node => node.kind === "component" && node.name === "Description"));
  const revisit = (id: string) => structured?.state.revisits?.find(item => item.lessonId === id ||
    structured.course.children.find(chapter => chapter.id === id)?.children.some(unit => unit.id === item.lessonId));
  const revisitState = (id: string) => {
    const item = revisit(id);
    return item ? { state: "revisit" as const, note: item.reason } : {};
  };
  const assignment = structured?.state.assignment;
  const offer = structured?.state.offer;
  const template = structured?.course.practice?.template;
  const practice = structured?.course.practice?.coaching;
  const goal = (target?: number) => target && practice ? `${target} ${practice.metric} · ${practice.minimum}% ${practice.quality}` : undefined;
  const choice = structured?.course.practice?.choice;
  const respond = (accept: boolean, alternate = false) => {
    if (!offer || stepBusy) return;
    void sectionRequest(`/practice-offers/${offer.id}`, "POST", { accept, alternate });
  };
  const selectedChapter = assignment?.resume && template ? { ...template, title: "Sensei", children: [template] }
    : structured?.course.children.find(chapter => chapter.id === structured.current.id || chapter.children.some(entry => entry.id === structured.lesson?.id)) ?? structured?.course.children[0];
  const art = courseArt(lesson.dojo, lesson.course?.appearance);
  const stages = assignment?.resume ? structured?.lesson?.challenges ?? [] : template?.challenges ?? [];
  const count = offer?.challenges?.length ?? stages.length;
  const setSize = count > 1 ? `${count} challenges` : offer?.challenges ? "1 challenge" : undefined;
  const courseCard = <div className="isolate px-3" data-shader-on-hover=""><CourseCard
    badge={structured?.course.credit && <CourseCredit compact credit={structured.course.credit} workspace={workspace} course={lesson.dojo} />}
    showVersion={Boolean(structured?.course.credit && lesson.course?.version)}
    course={{ title: lesson.title, version: lesson.course?.version, author: lesson.course?.author,
      repo: lesson.course?.repository, language: lesson.course?.language, lessons: lesson.course?.lessons, art, shader: lesson.course?.appearance?.shader }}
    enrolled={{ version: lesson.course?.version, progress: Math.round(lesson.completedLessons / (lesson.course?.lessons ?? lesson.lessons.length) * 100),
      label: selectedChapter?.title ?? `${lesson.lessons.length} lessons`, value: structured?.lesson?.title ?? (lesson.complete ? "Completed" : "In progress") }} /></div>;
  function changeSettings(values: Record<string, string | number | boolean | null>) {
    void sectionRequest("/settings", "PUT", { values, lesson: structured?.lesson?.id,
      challengeId: structured?.challenge?.id, control: structured?.state.practiceControl?.id });
  }
  const sectionCallbacks = {
    snapshot: lesson, workspace, busy: stepBusy,
    onRefresh: () => { void read<InteractiveSnapshot>(api(workspace, requestedCourse)).then(settle).catch(cause => setError(cause.message)); },
    onModifier: (id: string, active: boolean) => changeSettings({ [`modifier.${id}`]: active }),
    onDismiss: (id: string) => { void sectionRequest(`/notifications/${encodeURIComponent(id)}/dismiss`); },
    onSelect: (id: string, view: "introduction" | "activity" = "activity", challengeId?: string) => {
      void sectionRequest(`/sections/${encodeURIComponent(id)}`, "PUT", { view, challengeId });
    },
    onRecorded: (update: Pick<NonNullable<InteractiveSnapshot["structure"]>["state"], "results" | "revisits">) => {
      setLesson(previous => previous?.structure && previous.structure.state.id === structured?.state.id && previous.lessonId === lesson.lessonId
        ? { ...previous, structure: { ...previous.structure, state: { ...previous.structure.state, ...update } } } : previous);
    },
    onAction: (action: "slide.finish" | "lesson.finish") => { void sectionRequest("/actions", "POST", { action, lessonId: structured?.lesson?.id }); },
  };
  const deck = structured ? <MdxCourseMaterial {...sectionCallbacks} /> : isMdx ? <ChapterProvider key={lesson.lessonId} id={lesson.lessonId} complete={Boolean(lesson.chapterComplete)} onComplete={() => updateStep("complete")}>
    <Slides title={lesson.lessonTitle} step={lesson.step} total={lesson.totalSteps} busy={stepBusy} finishLabel={lesson.finishLabel}
      onPrevious={() => { const previous = lesson.slides[lesson.step - 1]; if (previous) void selectMaterial({ slideId: previous.id }); }}
      onNext={() => { void updateStep("next"); }}>
      <CourseContent basePath={basePath} workspaceId={workspace} courseId={lesson.dojo}>{material}</CourseContent>
    </Slides>
  </ChapterProvider> : lesson.deck && <SlideDeck testId="interactive-material" src={`${courseAssetUrl(lesson.deck, null, workspace, lesson.dojo, asset)}&embedded=true#1`} title={`${lesson.title} slides`}
    course={{ state: { ...lesson, busy: stepBusy, error }, onAction: (action, value) => {
      if (action === "exit") { void navigate({ to: "/" }); return; }
      if (action === "previous") { const previous = lesson.slides[lesson.step - 1]; if (previous) void selectMaterial({ slideId: previous.id }); return; }
      void updateStep(action, value);
    } }} />;
  const details = structured?.course.practice?.map;
  const report = map && details && !offer && <PracticeMap key={JSON.stringify([map.context, map.chapter])} map={map} details={details}
    asset={courseAssetUrl(details.asset, null, workspace, lesson.dojo, asset)} onClose={() => setMap(undefined)}
    onAsk={!offer && !assignment?.resume && opened && !opened.readOnly ? text => {
      chat.current?.send(text);
      setMap(undefined);
    } : undefined}
    onRevisit={assignment?.resume ? undefined : (lessonId, challengeId) => {
      setMap(undefined);
      sectionCallbacks.onSelect(lessonId, "activity", challengeId);
    }} />;
  const invitation = offer && template && <AskUserQuestions key={offer.id} size="compact" shortcutsRequireFocus
    disabled={stepBusy} onComplete={answers => {
      const answer = answers.practice?.selectedIds[0];
      respond(answer === "yes" || answer === "alternate", answer === "alternate");
    }} questions={[{ id: "practice", title: offer.reason, allowOther: false, options: [
      { id: "yes", title: choice?.primary ?? (structured?.course.practice?.authoring ? template.title : "Practice now"), description: goal(offer.target) ?? setSize ?? (offer.mode === "once" ? "One try" : "Repeat anytime") },
      ...(choice ? [{ id: "alternate", title: choice.alternate, description: setSize }] : []),
      { id: "no", title: "Keep going" },
    ] }]} />;
  return <div style={{ height: "100dvh" }}>
    <AgentChatWorkspace {...shell}
    settingsTabs={courseSettingsTabs(structured, stepBusy, changeSettings)}
    stageClassName={structured?.lesson?.view && structured.state.view !== "introduction" ? "aspect-auto! h-[clamp(24rem,56dvh,36rem)]" : undefined}
    navigation={structured ? [
      { id: "chapters", heading: "Chapters", layout: "chapters", before: courseCard,
        items: [...(structured.course.intro ? [{ id: `intro:${structured.course.id}`, label: structured.course.intro.title }] : []),
          ...(assignment && template ? [{ id: template.id, label: choice ? assignment.pattern === choice.pattern ? choice.alternate : choice.primary : template.title, icon: AiMagicIcon,
            palette: assignment.locked ? undefined : { color: courseColor(art), foreground: art.foreground ?? "#fff" },
            status: assignment.resume && setSize && <span className="text-xs tabular-nums">{stages.findIndex(item => item.id === structured.challenge?.id) + 1}/{stages.length}</span>,
            note: assignment.lastResult ?? goal(assignment.target) ?? assignment.reason,
            state: assignment.locked ? "locked" as const : undefined }] : []),
          ...structured.course.children.map((chapter, index) => ({ id: chapter.id, label: chapter.title, lines: 2 as const, marker: chapter.marker ?? String(index + 1).padStart(2, "0"),
          state: structured.state.completed.includes(chapter.id) ? "done" as const : structured.locked?.includes(chapter.id) ? "locked" as const : chapter.id === selectedChapter?.id ? "active" as const : undefined, ...revisitState(chapter.id) }))] },
      ...(assignment?.resume ? [] : [{ id: "lessons", heading: "Lessons", layout: "lessons" as const, transitionKey: `${lesson.dojo}-${selectedChapter?.id}`,
        items: [...(selectedChapter?.intro ? [{ id: `intro:${selectedChapter.id}`, label: selectedChapter.intro.title }] : []),
          ...(selectedChapter?.children ?? []).map((entry, index) => ({ id: entry.id, label: entry.title, lines: 2 as const, marker: String(index + 1).padStart(2, "0"), state: lesson.lessons.find(item => item.id === entry.id)?.state, ...revisitState(entry.id) }))] }]),
    ] : [{ id: "course", heading: isMdx ? "Chapters" : "Lessons", layout: "lessons", before: courseCard,
      items: lesson.lessons.map((item, index) => ({ id: item.id, label: item.title, marker: String(index + 1).padStart(2, "0"), state: item.state })) }]}
    active={structured ? [selectedChapter?.id ?? "", structured.lesson?.id ?? "", structured.state.view === "introduction" ? `intro:${structured.current.id}` : ""] : lesson.lessonId} navigationKey={lesson.dojo} navigationTransition={false}
    onNavigate={id => {
      if (structured) {
        if (id.startsWith("intro:")) { sectionCallbacks.onSelect(id.slice(6), "introduction"); return; }
        const review = revisit(id);
        if (review) { sectionCallbacks.onSelect(review.lessonId, "activity", review.challengeId); return; }
        const chapter = structured.course.children.find(item => item.id === id);
        const next = chapter?.intro ? chapter : chapter?.children[0] ?? selectedChapter?.children.find(item => item.id === id);
        sectionCallbacks.onSelect(next?.id ?? id, next?.intro ? "introduction" : "activity");
      } else void selectMaterial({ lessonId: id });
    }}
    crumbs={[{ label: "Dashboard", icon: <Icon icon={BackIcon} size={14} />, onClick: () => { void navigate({ to: "/" }); } }, { label: lesson.title }]}
    contentKind={structured ? structured.state.view === "introduction" ? "material" : structured.lesson?.activity === "Editor" ? "code" : structured.lesson?.activity === "Slides" ? "slides" : "material" : deck ? "slides" : "material"} editor={deck || null}
    evals={!courseEvalsEnabled ? undefined : structured ? <MdxCourseReview snapshot={lesson} workspaceId={workspace} onRefresh={() => { void read<InteractiveSnapshot>(api(workspace, requestedCourse)).then(settle).catch(cause => setError(cause.message)); }} />
      : isMdx ? <SlideCourseReview endpoint={api(workspace, lesson.dojo, "/review")} /> : undefined}
    commands={mentorCommands()} askAssistant={!courseHost} onCommand={(id, query) => {
      if (runHostCommand(id)) return;
      if (id === "ask" && query) chat.current?.send(query);
    }}
    details={structured ? (hasDescription || error) && <><MdxCourseMaterial {...sectionCallbacks} region="description" />{error && <p role="alert" className="text-sm text-destructive">{error}</p>}</> : deck ? <LessonBrief title={lesson.title} lead={lesson.course?.intro ? undefined : lesson.course?.description} resources={resources}>
      {lesson.course?.intro && <CourseContent basePath={null} workspaceId={workspace} courseId={lesson.dojo}>{lesson.course.intro.content.replace(/^# .+\r?\n+/, "")}</CourseContent>}
      {currentCourseControl}
    </LessonBrief> : <div data-testid="interactive-material">
      <InteractiveLesson title={lesson.title} lead={lesson.course?.description} slideTitle={current?.title ?? lesson.lessonTitle} slideId={current?.id ?? "complete"} resources={resources}
        step={lesson.step} totalSteps={lesson.totalSteps} complete={lesson.complete && !current} question={current?.type === "question"} unlockedStep={lesson.unlockedStep}
        onPrevious={() => { const previous = lesson.slides[lesson.step - 1]; if (previous) void selectMaterial({ slideId: previous.id }); }}
        response={lesson.response} answer={answer} onAnswerChange={setAnswer} busy={stepBusy}
        onAnswer={() => { void updateStep("answer"); }} onNext={() => { void updateStep("next"); }}
        explanation={current?.type === "question" ? <CourseContent basePath={current.explanationBase} workspaceId={workspace} courseId={lesson.dojo} diagrams={false}>{current.explanation}</CourseContent> : undefined}>
        <CourseContent basePath={basePath} workspaceId={workspace} courseId={lesson.dojo} diagrams={false}>{material}</CourseContent>
      </InteractiveLesson>
      {error && <p role="alert" className="mt-4 text-sm text-[var(--destructive)]">{error}</p>}
      {currentCourseControl}
    </div>}
    header={<span className="ui-as-chat__route ui-as-chat__speaker"><span className="ui-as-chat__dot" aria-hidden="true" /><b>Sensei</b>
      {!courseHost && <ConversationHistory workspaceId={workspace} persona="sensei" page={{ course: lesson.dojo }} current={opened?.id} agents={workspaceAgent.list}
        onPick={pick => { if (pick.agent !== workspaceAgent.selected) workspaceAgent.request(pick.agent, { id: pick.id, readOnly: false }); else openPick(pick.id); }} />}
      <span className="ui-as-chat__speaker-note">Teaches this lesson</span></span>}
    conversation={<CourseMentor key={runId} run={runId} lesson="" aboveComposer={report || invitation}
      practice={details && { title: details.title, open: () => {
        void read<Measurements | null>(api(workspace, lesson.dojo, "/practice-map")).then(result => {
          if (result) setMap(result);
          else setError("Complete more drills to see your progress.");
        }).catch(cause => setError(cause.message));
      } }}><AgentChat key={`${workspace}:${lesson.dojo}:${agentEpoch}`} embedded workspaceId={workspace} persona="sensei" page={{ course: lesson.dojo }} controls={chat} aboveComposer={report || invitation}
      sessionId={session} onOpened={setOpened}
      onSessionDropped={() => { void navigate({ to: "/learn/$runId/{-$lessonId}", params: { runId }, search: {}, replace: true }); }}
      onSwitchRequest={agentId => { if (opened) workspaceAgent.request(agentId, { id: opened.id, readOnly: false }); }}
      agents={workspaceAgent.agents} onAgentChange={workspaceAgent.request} agentChanging={workspaceAgent.switching} />{workspaceAgent.notice}{workspaceAgent.dialog}</CourseMentor>} />{toast}</div>;
}
