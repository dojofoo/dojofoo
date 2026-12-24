import type { WebCourse } from "@dojofoo/uix/web/catalog";
import type { MarketplaceCourse } from "./courses";
import { publications } from "../../../../courses/catalog";

/** Decorate real API data; artwork does not imply a rating or audit. */
export function toUIXCourse(course: MarketplaceCourse): WebCourse {
  const hue = [...course.id].reduce((value, character) => (value * 31 + character.charCodeAt(0)) % 360, 0);
  const glyph = ({ TypeScript: "TS", JavaScript: "JS", Python: "PY", Rust: "RS" } as Record<string, string>)[course.language] ?? course.language.slice(0, 3).toUpperCase();
  const edition = publications.find(item => course.id === `dojofoo/${item.name}`);
  const appearance = edition?.appearance;
  const shader = appearance?.shader ?? "topography";
  return {
    ...course,
    art: { hue, glyph, color: appearance?.color, foreground: appearance?.foreground,
      icon: edition && `/downloads/${edition.name}.png` },
    shader: shader === "squares" || shader === "waves" || shader === "opal" || shader === "network" ? shader : "topography",
  };
}
