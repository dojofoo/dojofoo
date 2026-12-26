import { parse } from "yaml";
import monkeytype from "../assets/monkeytype.png?inline";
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

/** Explore also offers audited remote courses. Onboarding stays offline. */
export const exploreCourses: typeof starterCourses = [...starterCourses, {
  id: "touch-typing", version: "0.1.1", title: "Touch typing", mode: "interactive", author: "dojofoo/monkeytype",
  blurb: "Build from individual fingers to short messages, then try typing a story by feel.",
  language: "English", categories: ["practice"], tags: ["Typing", "Keyboard", "Rollover", "Monkeytype"],
  shader: "squares", art: { icon: monkeytype, hue: 48, glyph: "T", color: "#e2b714", foreground: "#323437" }, lessonTitles: [
    "Find the anchors", "Home row words", "Reach and return", "Left index",
    "Right index", "Left middle", "Right middle", "Left ring",
    "Right ring", "Left little", "Right little", "Finding home again",
    "The first pair", "Keep the ending", "Change direction", "Lift and repeat",
    "From words to a line", "The missing hat", "Keep the last two letters", "A fish at home",
    "A very fast plate", "Left hand rolls", "Right hand rolls", "Change hands",
    "Small words in a pocket", "Frequent patterns", "The lost and found", "The clever bell",
    "Right Shift only", "Left Shift only", "Capital letters", "Lowercase starts",
    "A letter arrives", "Paper trails", "Lowercase and stops", "One mark at a time",
    "Pauses and stops", "A picnic in the rain", "Two digits at a time", "The number row",
    "Prices in small steps", "The night shop", "The fruit shop", "Small changes in lowercase",
    "Numbers and signs", "Read a price again", "The last train", "Open and close",
    "Short paths", "A very slow reply", "Less familiar signs", "Symbols in context",
    "Two consonants together", "The kitchen band", "An upside down party", "Same-finger reaches",
    "Night shift", "Uncommon neighbours", "A tiny circus", "The tiny horse",
    "Direction and repeats", "Library rules", "A familiar line", "The midnight market",
    "A fresh message", "A short paragraph", "A parade on wheels", "A shoe in the fridge",
    "The first ferry", "Seventeen flower pots", "A postcard from Lisbon", "The piano next door",
    "The red scarf",
  ],
}];
