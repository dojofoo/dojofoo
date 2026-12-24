/** Serializable course content, shared by the loader, native renderer and agent tools. */
export type CourseValue = string | number | boolean | null | CourseValue[] | { [key: string]: CourseValue };
export type CourseComponent = { kind: "component"; name: string; props: Record<string, CourseValue>; children: CourseNode[] };
export type CourseNode = CourseComponent | { kind: "markdown"; value: string };
export type CourseHook = { id: string; action: string };
type ModifierRules = Record<string, boolean | "disabled">;
export type CourseSection = {
  id: string; kind: "course" | "chapter" | "lesson" | "slide"; title: string;
  source: string; order: number; optional?: boolean; marker?: string; requires: string[]; document: CourseNode[];
  hooks: CourseHook[]; children: CourseSection[]; guidance?: string;
  activity?: "Slides" | "Editor" | "View";
  view?: { name: string; source: string; digest: string };
  modifierRules?: ModifierRules;
  challenges?: { id: string; title: string; modifierRules?: ModifierRules }[];
  intro?: { title: string; guidance?: string };
};
export type MdxCourse = CourseSection & {
  revision: string;
  practice?: {
    modifiers?: Record<string, string | { label: string; note: string }>;
    settingsTabs?: Record<string, Record<string, string>>;
    view: string; settings: Record<string, (string | boolean | number)[]>; notify?: "changes" | "review";
    history?: string; index?: string; authoring?: boolean;
    analysis?: { file: string; digest: string };
    map?: { asset: string; title: string; caption: string; checkpoints?: string[] };
    choice?: { primary: string; alternate: string; pattern: string };
    skill?: string; patterns?: string[];
    coaching?: { metric: string; quality: string; minimum: number; threshold: number; group: string; stalls?: boolean; encouragement?: boolean; recovery?: boolean };
    template?: CourseSection;
  };
  credit?: { name: string; url: string; logo?: string; figure?: string; icon?: string; frames?: Record<string, string>; placement?: "top" };
};

export const courseActions = [
  "agent.allow.slide.finish", "agent.allow.lesson.finish", "slide.finish", "lesson.finish",
  "chapter.finish", "course.finish",
] as const;
export const courseEvents = ["finish.requested", "lesson.completed", "chapter.completed", "course.completed", "practice.finished"] as const;

/** Props and placement are intentionally finite; course MDX is data, not application code. */
export const courseComponents: Record<string, { props: string[]; parents: string[]; activity?: CourseSection["activity"] }> = {
  "Course.Overview": { props: ["title", "summary"], parents: ["course", "chapter", "lesson"] },
  "Course.Footer": { props: [], parents: ["Course.Overview"] },
  "Course.Header": { props: ["src", "alt"], parents: ["Course.Overview"] },
  "Course.Features": { props: [], parents: ["Course.Overview"] },
  "Course.Feature": { props: ["title"], parents: ["Course.Features"] },
  "Course.Description": { props: [], parents: ["Course.Overview"] },
  "Course.Image": { props: ["src", "alt", "caption"], parents: ["Course.Header", "Course.Description"] },
  "Course.Video": { props: ["src", "title"], parents: ["Course.Header", "Course.Description"] },
  "Course.Curriculum": { props: ["title"], parents: ["Course.Overview"] },
  "Course.FAQ": { props: ["title"], parents: ["Course.Overview"] },
  "Course.Question": { props: ["title"], parents: ["Course.FAQ"] },
  "Course.Link": { props: ["href", "title", "note"], parents: ["Course.Overview", "Course.Description"] },
  Slides: { props: ["src"], parents: ["lesson"], activity: "Slides" },
  Editor: { props: ["file"], parents: ["lesson"], activity: "Editor" },
  Description: { props: ["when", "is"], parents: ["course", "chapter", "lesson", "slide", "Slides", "Editor"] },
  Navigation: { props: [], parents: ["Slides", "Editor"] },
  "Outlet.Navigation": { props: ["prev", "next"], parents: ["slide"] },
  "Button.Prev": { props: [], parents: ["Outlet.Navigation"] },
  "Button.Next": { props: [], parents: ["Outlet.Navigation"] },
  "Button.Finish": { props: [], parents: ["Outlet.Navigation"] },
  Tests: { props: ["files"], parents: ["Editor"] },
  OnPass: { props: [], parents: ["Tests"] },
  On: { props: ["event"], parents: ["course", "chapter", "lesson", "slide", "Slides", "Editor"] },
  Hook: { props: ["id", "action"], parents: ["course", "chapter", "lesson", "slide", "On", "OnPass"] },
  Dialog: { props: ["title", "celebrate", "confirm"], parents: ["On", "OnPass"] },
  Evals: { props: ["scope"], parents: ["course", "chapter", "lesson", "Editor", "Slides"] },
};
