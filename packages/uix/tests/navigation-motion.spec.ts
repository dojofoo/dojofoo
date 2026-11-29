import { expect, test } from "@playwright/test";
import { fadesPage, recordViewTransitions, slides, type RecordedTransition } from "./probes";

test("segmented selections keep the document steady and choices use a menu", async ({ page }) => {
  const transitions = await recordViewTransitions(page);
  await page.goto("/iframe.html?id=pages-dojo--content-window-settings&viewMode=story");
  const settings = page.getByRole("complementary", { name: "Settings", exact: true });
  await expect(settings).toBeVisible();
  const before = await settings.boundingBox();
  await settings.getByRole("tab", { name: "Material", exact: true }).click();
  await settings.getByRole("tab", { name: "Code", exact: true }).click();
  expect(await settings.boundingBox()).toEqual(before);
  expect(await transitions()).toEqual([]);
  const size = settings.getByRole("button", { name: /^Code font size:/ });
  const initial = Number((await size.getAttribute("aria-label") ?? await size.textContent())?.match(/([\d.]+) px/)?.[1]);
  const lineWidth = () => page.locator(".view-lines .view-line").first().evaluate(line => line.firstElementChild!.getBoundingClientRect().width);
  const width = await lineWidth();
  await size.click();
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  await page.getByRole("menuitemradio", { name: "14 px", exact: true }).click();
  await expect(settings.getByRole("button", { name: "Code font size: 14 px", exact: true })).toBeFocused();
  // Monospaced code scales with its font size
  await expect.poll(async () => (await lineWidth()) / width).toBeCloseTo(14 / initial, 2);
  await settings.getByRole("button", { name: "Code font size: 14 px", exact: true }).click();
  await expect(page.getByRole("menuitemradio", { name: "14 px", exact: true })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(settings.getByRole("button", { name: "Code font size: 15 px", exact: true })).toBeFocused();
  await settings.getByRole("button", { name: "Code font size: 15 px", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(settings.getByRole("button", { name: "Code font size: 15 px", exact: true })).toBeFocused();
  await page.locator(".ui-as-user").click();
  await expect(menu).toBeVisible();
});

test("the website course hero stays on its front", async ({ page }) => {
  await page.goto("/iframe.html?id=web-site--course&viewMode=story");
  const card = page.locator(".ui-crp-head__card .ui-course");
  await expect(card).toBeVisible();
  await expect(card.locator("button[aria-label*='show details']")).toHaveCount(0);
  await card.click();
  await expect(card.getByRole("button", { name: /show the front/ })).toHaveCount(0);
  await expect(card).toBeVisible();
});

test("website and docs navigation use named pane transitions without duplicate calls", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const transitions = await recordViewTransitions(page);
  await page.goto("/iframe.html?id=web-site--course&viewMode=story");
  await page.getByRole("link", { name: "All courses", exact: true }).click();
  await expect.poll(async () => (await transitions()).length).toBe(1);
  await page.getByRole("navigation", { name: "Site", exact: true }).getByRole("link", { name: "Help", exact: true }).click();
  await expect(page.getByRole("complementary", { name: "Pages" })).toBeVisible();
  await expect.poll(async () => (await transitions()).length).toBe(2);
  const [courses, help] = await transitions();
  // Neither page change cross-fades the whole window: the new content slides in from the right, the docs pages from the left
  expect(fadesPage(courses) || fadesPage(help)).toBe(false);
  expect(slides(courses, "new", "right")).toBe(true);
  expect(slides(help, "new", "left")).toBe(true);
  // The docs page is already there when its transition starts
  const heading = (await page.getByRole("heading", { level: 1 }).first().textContent())!.trim();
  expect(help.headings).toContain(heading);
});

test("slide controls sit below the deck and enforce first and last slide bounds", async ({ page }) => {
  await page.goto("/iframe.html?id=pages-dojo--learner-slides&viewMode=story");
  const navigation = page.getByRole("navigation", { name: "Slide navigation", exact: true });
  const previous = navigation.getByRole("button", { name: "Previous slide", exact: true });
  const next = navigation.getByRole("button", { name: "Next slide", exact: true });
  await expect(navigation.getByLabel("Slide progress", { exact: true })).toHaveText("1 / 3");
  const progress = page.getByRole("progressbar", { name: "Slide completion", exact: true });
  await expect(progress).toHaveAttribute("aria-valuenow", "1");
  await expect(progress).toHaveAttribute("aria-valuemax", "3");
  await expect(previous).toHaveText("Previous");
  await expect(next).toHaveText("Next");
  await expect(previous).toBeDisabled();
  await next.click();
  await expect(navigation.getByLabel("Slide progress", { exact: true })).toHaveText("2 / 3");
  await next.click();
  await expect(navigation.getByLabel("Slide progress", { exact: true })).toHaveText("3 / 3");
  await expect(progress).toHaveAttribute("aria-valuenow", "3");
  await expect(next).toBeDisabled();
  await previous.click();
  await expect(navigation.getByLabel("Slide progress", { exact: true })).toHaveText("2 / 3");
  const frame = (await page.getByTitle("Objects · Slidev").boundingBox())!;
  expect(Math.abs(frame.width / frame.height - 16 / 9)).toBeLessThan(.01);
  const controls = (await navigation.boundingBox())!;
  expect(controls.y).toBeGreaterThanOrEqual(frame.y + frame.height - 1);
  const counter = (await navigation.getByLabel("Slide progress", { exact: true }).boundingBox())!;
  expect(Math.abs(counter.x + counter.width / 2 - (controls.x + controls.width / 2))).toBeLessThan(1);
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileFrame = (await page.getByTitle("Objects · Slidev").boundingBox())!;
  expect(Math.abs(mobileFrame.width / mobileFrame.height - 16 / 9)).toBeLessThan(.01);
});

for (const reducedMotion of ["reduce", "no-preference"] as const) test(`pane transitions keep their direction and respect ${reducedMotion}`, async ({ page }) => {
  await page.emulateMedia({ reducedMotion });
  const transitions = await recordViewTransitions(page);
  await page.goto("/iframe.html?id=pages-dojo--learner-kata&viewMode=story");
  const moves = (transition: RecordedTransition) => transition.animations.filter(animation => animation.phase !== "group").flatMap(animation => animation.transforms).filter(value => value !== "none");
  await page.getByRole("button", { name: "Show settings", exact: true }).click();
  await expect.poll(async () => (await transitions()).length).toBe(1);
  const [opening] = await transitions();
  expect(fadesPage(opening)).toBe(false);
  if (reducedMotion === "reduce") {
    // Fewer and gentler: the panes fade, nothing moves
    expect(opening.animations.some(animation => animation.fades)).toBe(true);
    expect(moves(opening)).toEqual([]);
  } else {
    // Settings come out from behind the main window, a whole pane's width, without being scaled
    expect(opening.animations.some(animation => animation.phase === "new" && animation.transforms.includes("translateX(-100%)"))).toBe(true);
    expect(opening.animations.some(animation => animation.fades)).toBe(true);
    expect(moves(opening).some(value => value.includes("scale("))).toBe(false);
  }
  await page.getByRole("button", { name: "Collapse sidebar", exact: true }).click();
  await expect.poll(async () => (await transitions()).length).toBe(2);
  await expect.poll(() => page.locator(".ui-as-side").evaluate(element => element.getBoundingClientRect().width)).toBe(64);
  await page.getByRole("button", { name: "Hide settings", exact: true }).click();
  await expect.poll(async () => (await transitions()).length).toBe(3);
  const closing = (await transitions())[2];
  if (reducedMotion === "no-preference") {
    expect(closing.animations.some(animation => animation.phase === "old" && animation.transforms.includes("translateX(-100%)"))).toBe(true);
    expect(moves(closing).some(value => value.includes("scale("))).toBe(false);
  } else expect(moves(closing)).toEqual([]);
});
