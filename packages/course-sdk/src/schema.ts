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
export type ComponentDefinition = { props: readonly string[]; parents: readonly string[]; activity?: CourseSection["activity"]; example: string };
export const courseComponents = {
  "Course.Overview": { props: ["title", "summary"], parents: ["course", "chapter", "lesson"], example: '<Course.Overview><Course.Curriculum /></Course.Overview>' },
  "Course.Footer": { props: [], parents: ["Course.Overview"], example: '<Course.Footer />' },
  "Course.Header": { props: ["src", "alt", "ratio"], parents: ["Course.Overview"], example: '<Course.Header src="lake.webp" alt="Lake" ratio="2:1" />' },
  "Course.Features": { props: [], parents: ["Course.Overview"], example: '<Course.Features><Course.Feature title="Read">Read a trace.</Course.Feature></Course.Features>' },
  "Course.Feature": { props: ["title"], parents: ["Course.Features"], example: '<Course.Feature title="Read">Read a trace.</Course.Feature>' },
  "Course.Description": { props: [], parents: ["Course.Overview"], example: '<Course.Description>Start here.</Course.Description>' },
  "Course.Image": { props: ["src", "alt", "caption"], parents: ["Course.Header", "Course.Description"], example: '<Course.Image src="map.png" alt="Map" />' },
  "Course.Video": { props: ["src", "title"], parents: ["Course.Header", "Course.Description"], example: '<Course.Video src="demo.webm" title="Demo" />' },
  "Course.Curriculum": { props: ["title"], parents: ["Course.Overview"], example: '<Course.Curriculum />' },
  "Course.FAQ": { props: ["title"], parents: ["Course.Overview"], example: '<Course.FAQ><Course.Question title="When?">Today.</Course.Question></Course.FAQ>' },
  "Course.Question": { props: ["title"], parents: ["Course.FAQ"], example: '<Course.Question title="When?">Today.</Course.Question>' },
  "Course.Link": { props: ["href", "title", "note"], parents: ["Course.Overview", "Course.Description"], example: '<Course.Link href="https://dojo.foo/docs" title="Docs" />' },
  Slides: { props: ["src"], parents: ["lesson"], activity: "Slides", example: '<Slides><Navigation /></Slides>' },
  Editor: { props: ["file"], parents: ["lesson"], activity: "Editor", example: '<Editor file="./double.mjs"><Tests files={["./double.test.mjs"]} /></Editor>' },
  Description: { props: ["when", "is"], parents: ["course", "chapter", "lesson", "slide", "Slides", "Editor"], example: '<Description>Double the input.</Description>' },
  Navigation: { props: [], parents: ["Slides", "Editor"], example: '<Navigation />' },
  "Outlet.Navigation": { props: ["prev", "next"], parents: ["slide"], example: '<Outlet.Navigation prev={<Button.Prev />} next={<Button.Finish />} />' },
  "Button.Prev": { props: [], parents: ["Outlet.Navigation"], example: '<Button.Prev />' },
  "Button.Next": { props: [], parents: ["Outlet.Navigation"], example: '<Button.Next />' },
  "Button.Finish": { props: [], parents: ["Outlet.Navigation"], example: '<Button.Finish />' },
  Tests: { props: ["files"], parents: ["Editor"], example: '<Tests files={["./double.test.mjs"]} />' },
  OnPass: { props: [], parents: ["Tests"], example: '<OnPass><Hook action="lesson.finish" /></OnPass>' },
  On: { props: ["event"], parents: ["course", "chapter", "lesson", "slide", "Slides", "Editor"], example: '<On event="lesson.completed"><Dialog title="Finished">Review your work.</Dialog></On>' },
  Hook: { props: ["id", "action"], parents: ["course", "chapter", "lesson", "slide", "On", "OnPass"], example: '<Hook id="allow-finish" action="agent.allow.lesson.finish" />' },
  Dialog: { props: ["title", "celebrate", "confirm"], parents: ["On", "OnPass"], example: '<Dialog title="Finished">Review your work.</Dialog>' },
  Evals: { props: ["scope"], parents: ["course", "chapter", "lesson", "Editor", "Slides"], example: '<Evals scope="lesson" />' },
} as const satisfies Record<string, ComponentDefinition>;

export type ComponentName = keyof typeof courseComponents;
export type CourseAction = typeof courseActions[number];
export type CourseEvent = typeof courseEvents[number];

export function componentDefinition(name: string): ComponentDefinition | undefined {
  return Object.hasOwn(courseComponents, name) ? courseComponents[name as ComponentName] : undefined;
}
