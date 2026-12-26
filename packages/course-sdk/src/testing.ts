import { readFileSync, readdirSync, realpathSync } from "node:fs";
import { basename, dirname, relative, resolve, sep } from "node:path";
import { createProcessor } from "@mdx-js/mdx";
import { parse } from "yaml";
export { readMdxCourse } from "./mdx/course-reader.js";
export type { CourseSection, MdxCourse, CourseNode, CourseComponent } from "./schema.js";

export type SlideLesson = {
  id: string; title: string; source: string; requires: string[]; sensei?: string; finishLabel: string;
  slides: Array<{ id: string; title: string; type: "present"; content: string }>;
};

/** Read declarative MDX through the MDX parser. Course files never execute JavaScript. */
export function readSlideLessons(courseRoot: string, directory: string): SlideLesson[] {
  const root = realpathSync(courseRoot);
  function inside(path: string): string {
    const resolved = realpathSync(path);
    const rel = relative(root, resolved);
    if (rel === ".." || rel.startsWith(`..${sep}`) || rel.startsWith(sep)) throw new Error("Lesson asset escapes the course.");
    return resolved;
  }
  const base = inside(resolve(root, directory));
  const paths: string[] = [];
  function walk(dir: string) {
    const entries = readdirSync(dir, { withFileTypes: true });
    if (entries.some(entry => entry.name === "LESSON.mdx" && entry.isFile())) {
      paths.push(inside(resolve(dir, "LESSON.mdx"))); return;
    }
    for (const entry of entries.filter(entry => entry.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) walk(inside(resolve(dir, entry.name)));
  }
  walk(base);
  const directoryIds = new Map(paths.map(path => [dirname(path), relative(base, dirname(path)).replaceAll(sep, "/")]));
  const lessons = paths.map(path => {
    const text = readFileSync(path, "utf8");
    const frontmatter = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u);
    const meta = frontmatter ? parse(frontmatter[1]) : {};
    if (!meta || typeof meta !== "object" || Array.isArray(meta)) throw new Error("Lesson frontmatter must be a mapping.");
    const tree = createProcessor().parse(text.slice(frontmatter?.[0].length ?? 0));
    if (tree.children.length !== 1 || tree.children[0].type !== "mdxJsxFlowElement" || tree.children[0].name !== "Slides") {
      throw new Error("A slide lesson must compose one <Slides /> component; put its content in slide files.");
    }
    const component = tree.children[0];
    if (component.children.length) throw new Error("Slides content belongs in its slide files.");
    const props = new Map(component.attributes.map(attribute => {
      if (attribute.type !== "mdxJsxAttribute" || typeof attribute.name !== "string" || !["slides", "finishLabel"].includes(attribute.name)) {
        throw new Error("Unsupported Slides attribute; use declarative component props.");
      }
      return [attribute.name, attribute.value] as const;
    }));
    const value = props.get("slides");
    const statement = value && typeof value === "object" ? value.data?.estree?.body[0] : undefined;
    const expression = statement?.type === "ExpressionStatement" ? statement.expression : undefined;
    if (expression?.type !== "ArrayExpression" || !expression.elements.length) throw new Error("Slides requires a literal, nonempty array of file paths.");
    const slides = expression.elements.map((element, index) => {
      if (element?.type !== "Literal" || typeof element.value !== "string") throw new Error("Slides requires literal file paths, not executable expressions.");
      const file = inside(resolve(dirname(path), element.value));
      const content = readFileSync(file, "utf8");
      if (!content.trim()) throw new Error("Slide content must not be empty.");
      return { id: `slide-${index + 1}`, type: "present" as const, title: content.match(/^#\s+(.+)$/mu)?.[1] ?? basename(file), content: relative(root, file).replaceAll(sep, "/") };
    });
    const required = meta.requires === undefined ? [] : Array.isArray(meta.requires) ? meta.requires : [meta.requires];
    const requires = required.map((item: unknown) => {
      if (typeof item !== "string") throw new Error("Lesson prerequisites must be paths.");
      const id = directoryIds.get(resolve(dirname(path), item));
      if (!id) throw new Error(`Unknown lesson prerequisite: ${item}`);
      return id;
    });
    if (meta.title !== undefined && typeof meta.title !== "string") throw new Error("Lesson title must be text.");
    if (meta.order !== undefined && !Number.isFinite(meta.order)) throw new Error("Lesson order must be a number.");
    if (meta.sensei !== undefined && typeof meta.sensei !== "string") throw new Error("Sensei guidance must be a path.");
    const finishLabel = props.get("finishLabel") ?? "Finish chapter";
    if (typeof finishLabel !== "string" || !finishLabel.trim()) throw new Error("Finish label must be text.");
    return { id: directoryIds.get(dirname(path))!, title: meta.title ?? basename(dirname(path)).replace(/^\d+-/u, ""),
      source: relative(root, path).replaceAll(sep, "/"), requires, finishLabel, slides,
      ...(meta.sensei ? { sensei: relative(root, inside(resolve(dirname(path), meta.sensei))).replaceAll(sep, "/") } : {}), order: meta.order ?? 0 };
  }).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  if (!lessons.length) throw new Error("The course needs at least one LESSON.mdx.");
  const visiting = new Set<string>(); const visited = new Set<string>();
  function visit(id: string) {
    if (visiting.has(id)) throw new Error("Lesson prerequisites contain a cycle.");
    if (visited.has(id)) return;
    visiting.add(id); lessons.find(lesson => lesson.id === id)!.requires.forEach(visit); visiting.delete(id); visited.add(id);
  }
  lessons.forEach(lesson => visit(lesson.id));
  return lessons;
}
