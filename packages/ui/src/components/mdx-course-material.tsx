import { useCourses } from "@/components/course-host";
import { courseEvalsEnabled } from "@/lib/course-evals";
import { Fragment, lazy, Suspense, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { spring } from "@dojofoo/uix/lib/springs";
import { SlideDeck } from "@dojofoo/uix/components/slide-deck";
import { Button } from "@dojofoo/uix/components/button";
import { courseColor } from "@dojofoo/uix/components/course-card";
import { courseArt } from "@/lib/course-color";
import { LessonBrief } from "@dojofoo/uix/components/lesson-brief";
import { ScrollArea } from "@dojofoo/uix/components/scroll-area";
import { Icon } from "@dojofoo/uix/components/app-shell";
import { RevisitIcon } from "@dojofoo/uix/icons";
import { CheckboxIndicator } from "@dojofoo/uix/components/checkbox-indicator";
import { Course } from "./course-overview";
import type { CourseComponent, CourseNode } from "@dojofoo/course-sdk";
import { courseAssetUrl } from "@/lib/course-asset-url";
import { introductionMaterial } from "@/lib/teaching-document";
import type { InteractiveSnapshot } from "@/server/interactive/service";
import { CourseContent } from "./course-content";
import { CourseCredit } from "./course-credit";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";
import { MdxEditorWindow } from "./mdx-editor-window";
import { MdxCourseReview } from "./mdx-course-review";

const CourseView = lazy(() => import("./course-view"));

function Confetti({ art }: { art: ReturnType<typeof courseArt> }) {
  const reduce = useReducedMotion();
  const colors = ["var(--brand)", courseColor(art), "var(--fluid-foreground)", "var(--ui-on-ink, var(--opposite-ink))",
    art.foreground ?? "var(--primary-foreground)"];
  return <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-visible [--opposite-ink:var(--primary-foreground)] dark:[--opposite-ink:var(--card-foreground)]">
    {Array.from({ length: 60 }, (_, i) => {
      const side = i % 2 ? 1 : -1;
      const x = side * (95 + i * 41 % 265);
      const y = 40 + i * 23 % 125;
      const timing = { duration: 1.45 + (i % 5) * 0.13, delay: (i % 7) * 0.035 };
      return <motion.span key={i} className="absolute left-1/2 top-0 h-2.5 w-1.5 rounded-xs"
        style={{ backgroundColor: colors[i % colors.length] }}
        initial={{ x, y: 80 - y, rotate: i * 37, opacity: reduce ? 1 : 0 }}
        animate={reduce ? undefined : {
          x: [side * 72, x, x * 1.25], y: [76, -y, 250 + y],
          rotate: [i * 37, i * 37 + side * 500], opacity: [0, 1, 1, 0],
        }}
        transition={{ ...timing, x: { ...timing, times: [0, 0.4, 1], ease: "easeOut" },
          y: { ...timing, times: [0, 0.4, 1], ease: ["easeOut", "easeIn"] } }} />;
    })}
  </div>;
}

/** Render the authored composition inside the existing learning workspace. */
export function MdxCourseMaterial({ snapshot, workspace, busy, onSelect, onRecorded, onAction, onDismiss, onRefresh, onModifier, region = "window" }: {
  snapshot: InteractiveSnapshot; workspace: string; busy: boolean;
  onSelect(id: string, view?: "introduction" | "activity", challengeId?: string): void; onAction(action: "slide.finish" | "lesson.finish"): void;
  onRecorded(update: Pick<NonNullable<InteractiveSnapshot["structure"]>["state"], "results" | "revisits">): void;
  onDismiss(id: string): void;
  onModifier(id: string, active: boolean): void;
  onRefresh(): void;
  region?: "window" | "description";
}) {
  const { asset: resolveAsset } = useCourses();
  const content = snapshot.structure!;
  const { current, lesson, slide, state } = content;
  const section = lesson ?? current;
  const reduce = useReducedMotion();
  const reveal = { initial: { opacity: reduce ? 1 : 0 }, animate: { opacity: 1 }, transition: { ...spring.moderate, delay: reduce ? 0 : 0.04 } };
  const sourceBase = (source: string) => source.includes("/") ? source.slice(0, source.lastIndexOf("/")) : "";
  const position = lesson?.children.findIndex(item => item.id === slide?.id) ?? 0;
  function control(name: string) {
    const previous = lesson?.children[position - 1];
    if (name === "Button.Prev") return <Button size="sm" variant="secondary" disabled={busy || !previous} onClick={() => previous && onSelect(previous.id)}>Previous slide</Button>;
    if (name === "Button.Finish") return <Button size="sm" variant="secondary" disabled={busy || state.completed.includes(lesson?.id ?? "")}
      onClick={() => onAction("lesson.finish")}>{state.completed.includes(lesson?.id ?? "") ? "Lesson finished" : "Finish lesson"}</Button>;
    return <Button size="sm" variant="secondary" disabled={busy || !lesson?.children[position + 1]} onClick={() => onAction("slide.finish")}>Next slide</Button>;
  }
  const outlet = slide?.document.find((node): node is CourseComponent => node.kind === "component" && node.name === "Outlet.Navigation");
  function controls(value: unknown, fallback: string): ReactNode {
    return Array.isArray(value) ? value.map((node: CourseNode, index) => <Fragment key={index}>{node.kind === "component" ? control(node.name) : node.value}</Fragment>) : control(fallback);
  }
  function render(nodes: CourseNode[], source: string): ReactNode {
    return nodes.map((node, index) => {
      if (node.kind === "markdown") return <CourseContent key={index} basePath={sourceBase(source)} workspaceId={workspace} courseId={snapshot.dojo} prepared={snapshot.preparedMarkdown}>{node.value}</CourseContent>;
      if (node.name.startsWith("Course.")) {
        // The reader validates these literal props and media paths before rendering.
        const { src, alt, caption, href, note, title, summary, ratio } = node.props as Record<string, string>;
        const media = src && courseAssetUrl(src, sourceBase(source), workspace, snapshot.dojo, resolveAsset);
        const body = render(node.children, source);
        switch (node.name) {
          case "Course.Overview": return <Course.Overview key={index} label={title ?? section.title} title={title} summary={summary}>{body}</Course.Overview>;
          case "Course.Footer": return null; // Mounted outside the scrolling introduction.
          case "Course.Header": return <Course.Header key={index} ratio={ratio}>{media ? <Course.Image src={media} alt={alt} /> : body}</Course.Header>;
          case "Course.Image": return <Course.Image key={index} src={media} alt={alt} caption={caption} />;
          case "Course.Video": return <Course.Video key={index} src={media} title={title} />;
          case "Course.Features": return <Course.Features key={index}>{body}</Course.Features>;
          case "Course.Feature": return <Course.Feature key={index} title={title}>{body}</Course.Feature>;
          case "Course.Description": return <Course.Description key={index}>{body}</Course.Description>;
          case "Course.Curriculum": return <Course.Curriculum key={index} section={section} title={title} />;
          case "Course.FAQ": return <Course.FAQ key={index} title={title}>{body}</Course.FAQ>;
          case "Course.Question": return <Course.Question key={index} title={title}>{body}</Course.Question>;
          case "Course.Link": return <Course.Link key={index} href={href} title={title} note={note} />;
        }
      }
      if (node.name === "Slides") return <SlideDeck key={index} title={lesson?.title ?? section.title} testId="course-slides"
        navigationContent={<>{controls(outlet?.props.prev, "Button.Prev")}<output aria-label="Slide progress">{position + 1} / {lesson?.children.length ?? 0}</output>{controls(outlet?.props.next, "Button.Next")}</>}>
        {slide && render(slide.document, slide.source)}
      </SlideDeck>;
      if (node.name === "Description") return <LessonBrief key={index} title={section.title}>
        {state.assignment?.resume && <p className="mb-2">{state.assignment.reason}</p>}
        {render(node.children, source)}
        {state.assignment?.resume && state.assignment.target && content.course.practice?.coaching &&
          <p className="mt-2 text-sm text-(--muted)">Goal · {state.assignment.target} {content.course.practice.coaching.metric} · {content.course.practice.coaching.minimum}% {content.course.practice.coaching.quality}</p>}
      </LessonBrief>;
      if (section.view && node.name === section.view.name) return <Suspense key={`${workspace}/${state.id}`} fallback={<p className="sr-only" role="status">Opening activity…</p>}>
        <CourseView view={section.view} props={content.modifiers?.length
          ? { ...node.props, modifiers: Object.fromEntries(content.modifiers.map(item => [item.id, item.active])) }
          : node.props} structure={content} workspace={workspace} course={snapshot.dojo}
          busy={busy} onSelect={onSelect} onModifier={onModifier} onRecorded={onRecorded} onRefresh={onRefresh} onFinish={() => onAction("lesson.finish")} />
      </Suspense>;
      if (node.name === "Editor") return <MdxEditorWindow key={section.id} endpoint={`/api/workspaces/${encodeURIComponent(workspace)}/courses/${encodeURIComponent(snapshot.dojo)}/interactive/editor`} onChanged={onRefresh}
        navigation={node.children.some(child => child.kind === "component" && child.name === "Navigation")}>
        {render(node.children.filter(child => child.kind === "component" && ["Description", "Evals"].includes(child.name)), source)}
      </MdxEditorWindow>;
      if (node.name === "Evals") return courseEvalsEnabled ? <MdxCourseReview key={index} snapshot={snapshot} workspaceId={workspace} onRefresh={onRefresh} /> : null;
      // Behavior declarations and named outlets are interpreted by their owners.
      if (["Hook", "Navigation", "Outlet.Navigation", "On", "OnPass"].includes(node.name)) return null;
      return <p key={index} role="alert">The {node.name} component is not connected yet.</p>;
    });
  }
  const notification = state.notifications[0];
  const notificationOwner = notification && [content.course, ...content.course.children, ...content.course.children.flatMap(chapter => chapter.children)]
    .find(owner => owner.id === notification.section);
  const art = courseArt(snapshot.dojo, snapshot.course?.appearance);
  const celebrate = notification?.celebrate;
  const dialog = notification && <Dialog open onOpenChange={open => { if (!open && !busy) onDismiss(notification.id); }}>
    <DialogContent showCloseButton={!notification.confirm} finalFocus={state.assignment?.resume ? false : undefined}
      className={celebrate ? "flex flex-col items-center gap-3 overflow-visible rounded-2xl text-center" : undefined}>
      {celebrate && <Confetti art={art} />}
      {celebrate && content.course.credit?.figure &&
        <CourseCredit figureOnly credit={content.course.credit} workspace={workspace} course={snapshot.dojo} />}
      <DialogTitle className={celebrate ? "text-2xl font-semibold" : undefined}>{notification.title}</DialogTitle>
      {render(notification.content, notificationOwner?.source ?? section.source)}
      {notification.confirm && <Button size="sm" disabled={busy} className="mt-2"
        onClick={() => onDismiss(notification.id)}>{notification.confirm}</Button>}
    </DialogContent>
  </Dialog>;
  if (state.view === "introduction") {
    if (region === "description") return null;
    const start = () => {
      let next = section.kind === "lesson" ? section : section.children[0];
      while (next && next.kind !== "lesson" && !next.intro) next = next.children[0];
      if (next) onSelect(next.id, next.id !== section.id && next.intro ? "introduction" : "activity");
    };
    const introduction = introductionMaterial(section.document);
    const overview = introduction.find((node): node is CourseComponent => node.kind === "component" && node.name === "Course.Overview");
    const footer = overview?.children.some(node => node.kind === "component" && node.name === "Course.Footer");
    const action = <nav aria-label="Introduction navigation"><Button onClick={start} disabled={busy}>Continue</Button></nav>;
    return <motion.div key={section.id} {...reveal} className="flex min-h-0 flex-1 flex-col">
      <ScrollArea className="min-h-0 flex-1" viewportClassName="scroll-fade overscroll-contain"
        viewportProps={{ role: "region", "aria-label": section.title, tabIndex: 0 }}>
        <div className="space-y-6 p-6">
          {!overview && !introduction.some(node => node.kind === "markdown" && /^#\s/mu.test(node.value)) && <h1 className="text-2xl font-semibold">{section.title}</h1>}
          {render(introduction, section.source)}
          {!footer && action}
        </div>
      </ScrollArea>
      {footer && <Course.Footer>{action}</Course.Footer>}
      {dialog}
    </motion.div>;
  }
  const review = state.revisits?.find(item => item.lessonId === section.id);
  if (region === "description") return <motion.div key={section.id} {...reveal}>
    {render(section.document.filter(node => node.kind === "component" && node.name === "Description"), section.source)}
    {section.challenges && <section aria-label="Challenges" className="@container mt-4">
      {state.practiceControl?.reason && <p role="status" className="mb-2 text-sm text-(--muted)">{state.practiceControl.reason}</p>}
      {review && <p className="mb-2 flex items-center gap-2 text-sm text-(--text)"><Icon icon={RevisitIcon} size={16} /><span className="sr-only">Sensei suggests revisiting.</span>{review.reason}</p>}
      <div className="grid grid-cols-1 gap-x-3 gap-y-1 @min-[32rem]:grid-cols-2">
        {section.challenges.map(item => {
          const score = state.results?.[`${section.id}/${item.id}`];
          const current = item.id === content.challenge?.id;
          const suggested = review?.challengeId === item.id;
          return <button type="button" key={item.id} aria-current={current ? "step" : undefined} disabled={busy}
            className="group flex w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm only:col-span-full hover:bg-(--hover) aria-[current=step]:bg-(--hover) aria-[current=step]:text-(--text) aria-[current=step]:font-medium"
            onClick={() => onSelect(section.id, "activity", item.id)}>
            <CheckboxIndicator checked={Boolean(score)} />
            <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-2 wrap-anywhere">
              <span>{item.title}{score && <span className="sr-only"> Completed</span>}</span>
              {score && <span className="font-mono text-xs tabular-nums">{score}</span>}
            </span>
            {suggested && <span aria-label="Sensei suggests revisiting" role="img"><Icon icon={RevisitIcon} size={16} /></span>}
          </button>;
        })}
      </div>
    </section>}
    {!section.view && content.course.credit && <CourseCredit credit={content.course.credit} workspace={workspace} course={snapshot.dojo} />}
  </motion.div>;
  const document = section.document.filter(node => node.kind === "markdown" ? !section.intro : node.name !== "Description" && node.name !== "Course.Overview");
  const hasWindow = Boolean(section.activity);
  return <>{hasWindow ? render(document, section.source) : <div className="space-y-4 p-6">{render(document, section.source)}</div>}
    {dialog}
  </>;
}
