import type { Locator, Page } from "@playwright/test";

type Box = { x: number; y: number; width: number; height: number };
type Rgba = [number, number, number, number];

/** Screenshot an area of the page and read its pixels back, decoded by the page's own canvas */
export async function capture(page: Page, area: Box) {
  const clip = { x: Math.max(0, area.x), y: Math.max(0, area.y), width: area.width, height: area.height };
  const png = await page.screenshot({ clip, caret: "hide" });
  const image = await page.evaluate(async data => {
    const element = new Image();
    element.src = `data:image/png;base64,${data}`;
    await element.decode();
    const canvas = document.createElement("canvas");
    canvas.width = element.width;
    canvas.height = element.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(element, 0, 0);
    return { width: element.width, height: element.height, data: Array.from(context.getImageData(0, 0, element.width, element.height).data) };
  }, png.toString("base64"));
  const scale = image.width / clip.width;
  /** The pixel under a point given in page coordinates */
  return (x: number, y: number): Rgba => {
    const column = Math.min(image.width - 1, Math.max(0, Math.floor((x - clip.x) * scale)));
    const row = Math.min(image.height - 1, Math.max(0, Math.floor((y - clip.y) * scale)));
    const index = (row * image.width + column) * 4;
    return image.data.slice(index, index + 4) as Rgba;
  };
}

const distance = (a: Rgba, b: Rgba) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * How far along the diagonal from a corner of an element the page shows what is outside it before its own edge colour:
 * 0 for a square corner, more the rounder the corner. The element's edge must differ from what surrounds it.
 */
export async function cornerInset(locator: Locator, corner: "top-left" | "top-right" | "bottom-left" | "bottom-right" = "top-left") {
  const box = (await locator.boundingBox())!;
  const pixel = await capture(locator.page(), { x: box.x - 3, y: box.y - 3, width: box.width + 6, height: box.height + 6 });
  const right = corner.endsWith("right"), bottom = corner.startsWith("bottom");
  const edgeY = bottom ? box.y + box.height - 0.5 : box.y + 0.5;
  const outsideY = bottom ? box.y + box.height + 1.5 : box.y - 1.5;
  const middle = box.x + box.width / 2;
  const edge = pixel(middle, edgeY), outside = pixel(middle, outsideY);
  if (distance(edge, outside) < 8) throw new Error(`The element's edge ${edge} can't be told from its surroundings ${outside}`);
  const limit = Math.min(box.width, box.height) / 2;
  for (let step = 0; step < limit; step++) {
    const x = right ? box.x + box.width - 0.5 - step : box.x + 0.5 + step;
    const y = bottom ? box.y + box.height - 0.5 - step : box.y + 0.5 + step;
    const sample = pixel(x, y);
    if (distance(sample, edge) < distance(sample, outside)) return step;
  }
  return limit;
}

/** Whether a person could see the middle of an element: it isn't clipped away, covered or out of the window */
export function painted(locator: Locator) {
  return locator.evaluate(element => {
    const box = element.getBoundingClientRect();
    if (!box.width || !box.height) return false;
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return Boolean(hit && (element === hit || element.contains(hit)));
  });
}

export type RecordedAnimation = { phase: "old" | "new" | "group"; root: boolean; fades: boolean; transforms: string[] };
export type RecordedTransition = { animations: RecordedAnimation[]; dark: boolean; headings: string[] };

/**
 * Records what each native view transition visibly does once it starts: which snapshots fade or move, and how the page
 * looks then. Only the browser's transition API is tapped, to know when to look.
 */
export async function recordViewTransitions(page: Page) {
  await page.addInitScript(() => {
    const native = document.startViewTransition.bind(document);
    const log: unknown[] = [];
    (window as unknown as { __viewTransitions: unknown[] }).__viewTransitions = log;
    document.startViewTransition = ((options: Parameters<typeof native>[0]) => {
      const transition = native(options);
      transition.ready.then(() => {
        const animations = document.getAnimations().flatMap(animation => {
          const effect = animation.effect as KeyframeEffect | null;
          const pseudo = effect?.pseudoElement ?? "";
          const match = /^::view-transition-(old|new|group)\((.*)\)$/.exec(pseudo);
          if (!effect || !match) return [];
          const frames = effect.getKeyframes();
          const opacities = new Set(frames.map(frame => String(frame.opacity ?? "1")));
          return [{ phase: match[1], root: match[2] === "root", fades: opacities.size > 1, transforms: frames.map(frame => String(frame.transform ?? "none")) }];
        });
        // The page's background as drawn, whatever colour space the styles use
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1;
        const context = canvas.getContext("2d")!;
        context.fillStyle = getComputedStyle(document.body).backgroundColor;
        context.fillRect(0, 0, 1, 1);
        const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
        log.push({ animations, dark: 0.2126 * r + 0.7152 * g + 0.0722 * b < 128, headings: Array.from(document.querySelectorAll("h1, h2"), heading => heading.textContent?.trim() ?? "") });
      }).catch(() => {});
      return transition;
    }) as typeof document.startViewTransition;
  });
  return () => page.evaluate(() => (window as unknown as { __viewTransitions: RecordedTransition[] }).__viewTransitions);
}

/** A transition that cross-fades the whole page */
export const fadesPage = (transition: RecordedTransition) => transition.animations.some(animation => animation.root && animation.fades);
/** Moves a snapshot sideways: entering from the left (negative) or the right (positive) */
export const slides = (transition: RecordedTransition, phase: "old" | "new", direction: "left" | "right") =>
  transition.animations.some(animation => animation.phase === phase && !animation.root
    && animation.transforms.some(value => (direction === "left" ? /^translateX\(-/ : /^translateX\(\d*\.?\d*[1-9]/).test(value)));
