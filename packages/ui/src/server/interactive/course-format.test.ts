import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { afterEach, expect, it } from "vitest";
import { readMdxCourse } from "@dojofoo/course-sdk/testing";

const roots: string[] = [];
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })));
function fixture() {
  const root = mkdtempSync(resolve(tmpdir(), "dojo-course-format-")); roots.push(root);
  const put = (path: string, value: string) => {
    mkdirSync(dirname(resolve(root, path)), { recursive: true });
    writeFileSync(resolve(root, path), value);
  };
  put("index.mdx", "---\nid: tour\ntitle: How to use dojofoo\n---\n# Welcome\n\nA complete course.");
  put("DOJO.md", "Shared teaching context.");
  put("chapters/first/index.mdx", "---\nid: foundations\ntitle: Foundations\n---\n# Foundations\n\nUnderstand the workspace.");
  const lesson = "chapters/first/lessons/workspace";
  put(`${lesson}/index.mdx`, `---\nid: workspace\ntitle: The workspace\n---\n<Slides>\n  <Navigation />\n</Slides>\n\n<Description>Find your way around.</Description>\n\n<Hook id="allow-advance" action="agent.allow.slide.finish" />`);
  put(`${lesson}/SENSEI.md`, "Teach the workspace without claiming mastery from a click.");
  put(`${lesson}/slides/01-start.mdx`, "---\nid: orientation\n---\n# Orientation\n\nFind the material.");
  put(`${lesson}/slides/02-summary.mdx`, `---\nid: summary\n---\n# Summary\n\n<Outlet.Navigation prev={<Button.Prev />} next={<><Button.Finish /></>} />\n\n<Hook id="allow-finish" action="agent.allow.lesson.finish" />`);
  return { root, put, lesson };
}

it("accepts positive course header ratios and rejects malformed dimensions", () => {
  const { root, put } = fixture();
  put("demo.webm", "course media");
  const header = (ratio: string) => {
    put("index.mdx", `---\nid: tour\ntitle: Tour\nintro: true\n---\n<Course.Overview>
  <Course.Header ratio="${ratio}">
    <Course.Video src="demo.webm" title="Demo" />
  </Course.Header>
</Course.Overview>`);
    return readMdxCourse(root);
  };
  expect(header("5:2.5").document).toMatchObject([{ children: [{ props: { ratio: "5:2.5" } }] }]);
  for (const invalid of ["2:0", "-1:2", "1:2:3", "5px:2"]) expect(() => header(invalid)).toThrow("ratio");
});

it("reads opt-in introductions and their custom menu labels", () => {
  const { root, put } = fixture();
  put("index.mdx", "---\nid: tour\nintro: true\n---\n# Welcome");
  put("chapters/first/index.mdx", '---\nid: foundations\nintro:\n  title: Before you begin\n---\n# Foundations');
  const course = readMdxCourse(root);
  expect(course.intro).toEqual({ title: "Intro" });
  expect(course.children[0].intro).toEqual({ title: "Before you begin" });
  expect(course.children[0].children[0].intro).toBeUndefined();
  put("index.mdx", '---\nid: tour\nintro: 42\n---\n# Welcome');
  expect(() => readMdxCourse(root)).toThrow("Intro must be");
});

it("discovers chapter and lesson introductions separately from the lesson's slide window", () => {
  const { root } = fixture();
  const course = readMdxCourse(root);
  expect(course).toMatchObject({ id: "tour", title: "How to use dojofoo", kind: "course", guidance: "DOJO.md" });
  expect(course.children.map(chapter => chapter.id)).toEqual(["foundations"]);
  const lesson = course.children[0].children[0];
  expect(lesson).toMatchObject({ id: "workspace", kind: "lesson", guidance: "chapters/first/lessons/workspace/SENSEI.md", activity: "Slides" });
  expect(lesson.children.map(slide => slide.id)).toEqual(["orientation", "summary"]);
  expect(lesson.document.some(node => node.kind === "component" && node.name === "Description")).toBe(true);
  expect(lesson.hooks).toEqual([{ id: "allow-advance", action: "agent.allow.slide.finish" }]);
});

it("preserves navigation component slots and standalone slide hooks without executing them", () => {
  const { root } = fixture();
  const slide = readMdxCourse(root).children[0].children[0].children[1];
  const outlet = slide.document.find(node => node.kind === "component" && node.name === "Outlet.Navigation");
  expect(outlet).toMatchObject({ props: {
    prev: [{ kind: "component", name: "Button.Prev" }],
    next: [{ kind: "component", name: "Button.Finish" }],
  } });
  expect(slide.hooks).toEqual([{ id: "allow-finish", action: "agent.allow.lesson.finish" }]);
});

it("orders sections by explicit order then filename and resolves prerequisites by stable identity", () => {
  const { root, put } = fixture();
  put("chapters/earlier/index.mdx", "---\nid: setup\ntitle: Setup\norder: -1\n---\nPrepare.");
  put("chapters/earlier/lessons/install/index.mdx", "---\nid: install\ntitle: Install\n---\n<Editor file=\"./kata.ts\"><Tests files={[\"./kata.test.ts\"]}><OnPass><Hook action=\"lesson.finish\" /></OnPass></Tests><Navigation /></Editor>");
  put("chapters/earlier/lessons/install/kata.ts", "export const value = 0;");
  put("chapters/earlier/lessons/install/kata.test.ts", "// fixture checks");
  put("chapters/first/lessons/workspace/index.mdx", "---\nid: workspace\nrequires: install\n---\n<Slides><Navigation /></Slides>");
  const course = readMdxCourse(root);
  expect(course.children.map(chapter => chapter.id)).toEqual(["setup", "foundations"]);
  expect(course.children[0].children[0]).toMatchObject({ activity: "Editor", hooks: [] });
  expect(course.children[1].children[0].requires).toEqual(["install"]);
});

it("keeps directory slides and their assets together and pins the content revision", () => {
  const { root, put, lesson } = fixture();
  put(`${lesson}/slides/03-example/index.mdx`, "---\nid: example\n---\n# Example\n\n![A diagram](./diagram.svg)");
  put(`${lesson}/slides/03-example/diagram.svg`, "<svg />");
  const before = readMdxCourse(root);
  expect(before.children[0].children[0].children.at(-1)).toMatchObject({ id: "example", source: `${lesson}/slides/03-example/index.mdx` });
  put(`${lesson}/slides/03-example/index.mdx`, "---\nid: example\n---\n# Revised example");
  expect(readMdxCourse(root).revision).not.toBe(before.revision);
});

it("rejects unknown prerequisites and prerequisite cycles", () => {
  const { root, put, lesson } = fixture();
  put(`${lesson}/index.mdx`, "---\nid: workspace\nrequires: missing\n---\n<Slides />");
  expect(() => readMdxCourse(root)).toThrow("Unknown prerequisite");
  put(`${lesson}/index.mdx`, "---\nid: workspace\nrequires: workspace\n---\n<Slides />");
  expect(() => readMdxCourse(root)).toThrow("prerequisite cycle");
});

it.each([
  ["<Navigation />", "Navigation requires"],
  ["<Slides /><Hook id=\"x\" action=\"invented\" />", "Unknown action"],
  ["<Slides src={getSlides()} />", "declarative"],
  ["<Slides /><Outlet.Navigation next={<button onClick={() => steal()}>Finish</button>} />", "registered"],
  ["<Slides /><Hook action=\"agent.allow.lesson.finish\" />", "stable id"],
  ["import x from './anything.js'\n\n<Slides />", "declarative"],
])("rejects unsupported authoring behavior with a source diagnostic: %s", (body, message) => {
  const { root, put, lesson } = fixture();
  put(`${lesson}/index.mdx`, `---\nid: workspace\ntitle: Workspace\n---\n${body}`);
  expect(() => readMdxCourse(root)).toThrow(message);
});

it("rejects duplicate stable identities and resources outside the course", () => {
  const { root, put, lesson } = fixture();
  put(`${lesson}/slides/02-summary.mdx`, "---\nid: orientation\n---\n# Duplicate");
  expect(() => readMdxCourse(root)).toThrow("Duplicate section id");
  put(`${lesson}/slides/02-summary.mdx`, "# Summary");
  symlinkSync(tmpdir(), resolve(root, lesson, "slides/external"));
  expect(() => readMdxCourse(root)).toThrow("escapes the course");
});

it("loads the authored documentation course using the same discovered section contract", () => {
  const course = readMdxCourse(resolve(import.meta.dirname, "../../../../../courses/how-to-use-dojofoo"));
  const lessons = course.children.flatMap(chapter => chapter.children);
  expect(course.id).toBe("how-to-use-dojofoo");
  expect(lessons.length).toBeGreaterThan(1);
  for (const lesson of lessons) {
    expect(lesson.activity).toBe("Slides");
    expect(lesson.children.length).toBeGreaterThan(1);
    expect(lesson.children.at(-1)?.hooks.some(hook => hook.action === "agent.allow.lesson.finish")).toBe(true);
  }
});

it("keeps the course revision stable while the learner edits an Editor file", () => {
  const { root, put, lesson } = fixture();
  put(`${lesson}/index.mdx`, "---\nid: workspace\n---\n<Editor file=\"./kata.mjs\"><Tests files={[\"./kata.test.mjs\"]} /><Navigation /></Editor>");
  put(`${lesson}/kata.mjs`, "export const value = 0;");
  put(`${lesson}/kata.test.mjs`, "// unchanged checks");
  const before = readMdxCourse(root).revision;
  put(`${lesson}/kata.mjs`, "export const value = 1;");
  expect(readMdxCourse(root).revision).toBe(before);
});
