import { parse } from "yaml";
import type { ExploreCourse } from "@dojofoo/uix/containers/course-explore";
import createManifest from "../../../../courses/create-your-own-dojo/dojo.yaml?raw";
import runManifest from "../../../../courses/how-to-use-dojofoo/dojo.yaml?raw";
import createCurriculum from "../../../../courses/create-your-own-dojo/lessons/intro.json";
const runLessons = import.meta.glob<string>("../../../../courses/how-to-use-dojofoo/chapters/*/lessons/*/index.mdx", { query: "?raw", import: "default", eager: true });
const runLessonTitles = Object.entries(runLessons).sort(([a], [b]) => a.localeCompare(b)).map(([, source]) =>
  (parse(source.match(/^---\s*\n([\s\S]*?)\n---/u)?.[1] ?? "") as { title: string }).title);

/** Always-available draft shells. Opening these does not claim a filesystem installation. */
export const starterCourses: (ExploreCourse & { mode: "interactive"; author: string; lessonTitles: string[]; tags: string[] })[] = [
  { source: createManifest, title: "Create your own dojo", hue: 350, categories: ["authoring"] },
  { source: runManifest, title: "How to use dojofoo", hue: 170, categories: ["getting-started"] },
].map(({ source, title, hue, categories }) => {
  const manifest = parse(source) as { name: string; title: string; version: string; description: string; language?: string; tags?: string[] };
  return { id: manifest.name, title: manifest.title, version: manifest.version, blurb: manifest.description, language: manifest.language,
    mode: "interactive", author: "Dojo.foo", tags: manifest.tags ?? [],
    lessonTitles: manifest.name === "how-to-use-dojofoo" ? runLessonTitles : [createCurriculum.title],
    categories, art: { hue, glyph: "D" } };
});
