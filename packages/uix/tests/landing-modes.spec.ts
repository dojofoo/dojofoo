import { expect, test } from "@playwright/test";
import { capture } from "./probes";

const landing = "/iframe.html?id=web-site--landing&viewMode=story";

test("mode windows, carousel controls and keyboard selection stay synchronized on desktop and phone", async ({ page }) => {
  await page.goto(landing);
  const section = page.locator("[data-learning-modes]");
  const carousel = page.getByRole("region", { name: "Learning modes", exact: true });
  await expect(carousel.getByRole("tab", { name: "Interview Mode", exact: true })).toHaveAttribute("aria-selected", "true");
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await section.getByRole("button", { name: "Authoring Mode", exact: true }).click({ position: { x: 16, y: 12 } });
    await expect(carousel.getByRole("tab", { name: "Authoring Mode", exact: true })).toHaveAttribute("aria-selected", "true");
    await expect(carousel.getByRole("heading", { name: "Create your own tutor-guided learning or interview", exact: true })).toBeVisible();
    await carousel.getByRole("tab", { name: "Course Mode", exact: true }).click();
    await expect(section.getByRole("button", { name: "Course Mode", exact: true })).toHaveAttribute("aria-pressed", "true");
    await section.getByRole("button", { name: "Interview Mode", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(carousel.getByRole("tab", { name: "Interview Mode", exact: true })).toHaveAttribute("aria-selected", "true");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await expect(carousel.getByRole("button", { name: "Pause slide rotation", exact: true })).toHaveCount(0);
});

test("autoplay keeps advancing on hover with synchronized windows and indicators only", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.install();
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(landing);
  const carousel = page.getByRole("region", { name: "Learning modes", exact: true });
  await carousel.scrollIntoViewIfNeeded();
  await expect(carousel.getByRole("tab", { name: "Interview Mode", exact: true })).toHaveAttribute("aria-selected", "true");
  await page.mouse.click(5, 5);
  await carousel.getByRole("group", { name: "Slides", exact: true }).hover();
  // Each slide shows for eight seconds
  await page.clock.runFor(8_500);
  await expect(carousel.getByRole("tab", { name: "Course Mode", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("[data-learning-modes]").getByRole("button", { name: "Course Mode", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(carousel.getByRole("heading", { name: "Learn anything with a tutor next to you", exact: true })).toBeVisible();
  await expect(carousel.getByRole("button")).toHaveCount(0);
  await expect(page.getByText("Three modes", { exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the active indicator fills with its slide timer", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.install();
  await page.goto(landing);
  const carousel = page.getByRole("region", { name: "Learning modes", exact: true });
  await carousel.scrollIntoViewIfNeeded();
  await page.mouse.click(5, 5);
  await expect(carousel.getByRole("tab", { name: "Interview Mode", exact: true })).toHaveAttribute("aria-selected", "true");
  await page.clock.pauseAt(Date.now() + 500);
  // How much of the active pill shows its fill colour, read off the screen along its middle: the fill enters from the left
  const filled = async () => {
    const tab = carousel.getByRole("tab", { selected: true });
    const box = (await tab.boundingBox())!;
    const pixel = await capture(page, box);
    const y = box.y + box.height / 2;
    const row = Array.from({ length: Math.floor(box.width) }, (_, x) => pixel(box.x + x + 0.5, y));
    const outside = row[0];
    const pill = row.filter(color => Math.hypot(color[0] - outside[0], color[1] - outside[1], color[2] - outside[2]) > 8);
    const fill = pill[1];
    return pill.filter(color => Math.hypot(color[0] - fill[0], color[1] - fill[1], color[2] - fill[2]) < 48).length / pill.length;
  };
  const start = await filled();
  expect(start).toBeLessThan(.5);
  await page.clock.runFor(2_000);
  const later = await filled();
  expect(later).toBeGreaterThan(start + .1);
  await page.clock.runFor(2_000);
  expect(await filled()).toBeGreaterThan(later + .1);
  await page.clock.runFor(4_500);
  await expect(carousel.getByRole("tab", { name: "Course Mode", exact: true })).toHaveAttribute("aria-selected", "true");
  expect(await filled()).toBeLessThan(.5);
});
