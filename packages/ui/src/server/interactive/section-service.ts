import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { dojoDir, readCourseManifest, readDojoRc } from "@dojofoo/config";
import { observeCourseRun } from "@dojofoo/config/local-state";
import { readMdxCourse, type CourseSection } from "@dojofoo/course-sdk/testing";
import { CourseRun, preferenceKey } from "./course-run";
import type { InteractiveSnapshot } from "./service";

export function sectionRun(root: string, requested?: string): CourseRun | null {
  const dojo = requested ?? readDojoRc(root).currentDojo;
  if (!dojo) return null;
  const directory = dojoDir(root, dojo);
  if (!existsSync(resolve(directory, "index.mdx"))) return null;
  const course = readMdxCourse(directory);
  return new CourseRun(root, course, observeCourseRun(root, dojo).runId, directory);
}

export function sectionSnapshot(root: string, requested?: string): InteractiveSnapshot | null {
  const run = sectionRun(root, requested);
  if (!run) return null;
  const dojo = requested ?? readDojoRc(root).currentDojo!;
  const manifest = readCourseManifest(root, dojo);
  const { current, lesson, challenge, state } = run.context();
  const lessons = run.course.children.flatMap(chapter => chapter.children);
  const required = run.course.children.filter(chapter => !chapter.optional).flatMap(chapter => chapter.children);
  const slide = state.view === "introduction" ? undefined : current.kind === "slide" ? current : lesson?.activity === "Slides" ? lesson.children[0] : undefined;
  const step = lesson && slide ? lesson.children.findIndex(item => item.id === slide.id) : 0;
  const status = (entry: CourseSection) => state.completed.includes(entry.id) ? "done" as const
    : run.locked(entry.id, state) ? "locked" as const
    : entry.id === lesson?.id ? "active" as const : undefined;
  return {
    format: "mdx-course", dojo, title: manifest.title ?? run.course.title,
    structure: { course: run.course, current, lesson, slide, state, challenge, modifiers: run.modifiersFor(lesson, state),
      ...(lesson && state.preferences ? { preferences: {
        course: state.preferences[preferenceKey(lesson, "course")] ?? {},
        lesson: state.preferences[preferenceKey(lesson, "lesson")] ?? {},
        ...(challenge && { challenge: state.preferences[preferenceKey(lesson, "challenge", challenge.id)] ?? {} }),
      } } : {}),
      locked: [...run.course.children, ...lessons].filter(entry => run.locked(entry.id, state)).map(entry => entry.id) },
    course: { name: manifest.name, version: manifest.version, description: manifest.description,
      appearance: manifest.appearance, author: manifest.author, repository: manifest.repository,
      language: manifest.language, lessons: required.length },
    lessonId: lesson?.id ?? current.id, lessonIndex: Math.max(0, lessons.findIndex(item => item.id === lesson?.id)),
    lessonTitle: lesson?.title ?? current.title, completedLessons: required.filter(entry => state.completed.includes(entry.id)).length,
    lessons: lessons.map(entry => ({ id: entry.id, title: entry.title, state: status(entry) })),
    slides: lesson?.children.map(entry => ({ id: entry.id, title: entry.title, locked: false })) ?? [],
    step, totalSteps: lesson?.children.length ?? 0, unlockedStep: Math.max(0, (lesson?.children.length ?? 1) - 1),
    current: null, references: [], response: null,
    complete: state.completed.includes(run.course.id), courseCurrent: readDojoRc(root).currentDojo === dojo,
  };
}
