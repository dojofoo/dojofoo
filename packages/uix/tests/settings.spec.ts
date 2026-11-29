import { expect, test } from "@playwright/test";
import { fadesPage, recordViewTransitions } from "./probes";

for (const story of ["learner-kata", "course-authoring"]) test(`avatar settings opens the theme page from ${story}`, async ({ page }) => {
  await page.goto(`/iframe.html?id=pages-dojo--${story}&viewMode=story`);
  const code = page.getByRole("textbox", { name: "Code editor", exact: true });
  await code.focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("\n// account settings keeps this edit");
  await page.locator(".ui-as-user").click();
  await page.getByRole("menuitem", { name: "Settings", exact: true }).click();
  const settings = page.getByRole("region", { name: "Account settings", exact: true });
  const heading = settings.getByRole("heading", { name: "Settings", exact: true });
  await expect(heading).toBeVisible();
  expect((await heading.boundingBox())!.y).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollTop)).toBe(0);
  await expect(settings.getByRole("tab", { name: "Theme", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(settings.getByRole("tab", { name: "Billing", exact: true })).toHaveCount(0);
  await expect(settings.getByRole("radiogroup", { name: "Theme", exact: true })).toBeVisible();
  await expect(settings.getByRole("radiogroup", { name: "Color scheme", exact: true })).toBeVisible();
  await expect(settings.getByRole("textbox", { name: "Code editor", exact: true })).toBeVisible();
  // Picking a theme recolours the interface
  const background = () => settings.getByRole("radio", { name: "Japan Blues", exact: true }).evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d")!;
    context.fillStyle = getComputedStyle(document.body).backgroundColor;
    context.fillRect(0, 0, 1, 1);
    return Array.from(context.getImageData(0, 0, 1, 1).data);
  });
  const before = await background();
  await settings.getByRole("radio", { name: "Japan Blues", exact: true }).click();
  await expect(settings.getByRole("radio", { name: "Japan Blues", exact: true })).toBeChecked();
  await expect.poll(background).not.toEqual(before);
  await settings.getByRole("button", { name: "Back to workspace", exact: true }).click();
  await expect(page.getByRole("region", { name: "Course conversation", exact: true })).toBeVisible();
  await expect(page.locator(".view-lines")).toContainText("// account settings keeps this edit");
});

test("dashboard settings fits the main window on desktop and phone", async ({ page }) => {
  await page.goto("/iframe.html?id=pages-dojo--explore&viewMode=story");
  await page.locator(".ui-as-user").click();
  await page.getByRole("menuitem", { name: "Settings", exact: true }).click();
  const settings = page.getByRole("region", { name: "Account settings", exact: true });
  await expect(settings.getByRole("textbox", { name: "Code editor", exact: true })).toBeVisible();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(async () => (await settings.getByRole("heading", { name: "Settings", exact: true }).boundingBox())!.y).toBeGreaterThan(0);
    expect(await page.evaluate(() => document.documentElement.scrollTop)).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // The dashboard behind the settings page doesn't show through
    await expect(page.getByText("Find your next course", { exact: true })).toBeHidden();
  }
});

test("appearance rows align with the centered settings content", async ({ page }) => {
  await page.goto("/iframe.html?id=pages-dojo--settings&viewMode=story");
  const settings = page.getByRole("region", { name: "Account settings", exact: true });
  await expect(settings.getByRole("radio", { name: "Default", exact: true })).toBeVisible();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    // Read parent and children in one layout frame while the breakpoint reflows.
    await expect.poll(() => page.locator(".ui-sb__content").evaluate(content => {
      const body = content.getBoundingClientRect();
      const errors: string[] = [];
      for (const group of content.querySelectorAll('[role="radiogroup"]')) {
        const bounds = group.getBoundingClientRect();
        const name = group.getAttribute("aria-label");
        if (bounds.x < body.x || bounds.right > body.right + 1) errors.push(`${name} exceeds content`);
        for (const radio of group.querySelectorAll('[role="radio"]')) {
          const box = radio.getBoundingClientRect();
          if (Math.abs(box.x - bounds.x) >= 1 || Math.abs(box.width - bounds.width) >= 1) errors.push(`${name} row is shifted`);
        }
      }
      return errors;
    })).toEqual([]);
  }
});

test("theme fades and page changes use distinct native transitions", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const transitions = await recordViewTransitions(page);
  await page.goto("/iframe.html?id=pages-dojo--explore&viewMode=story");
  await page.getByRole("button", { name: /^Courses/ }).first().click();
  await expect(page.getByRole("heading", { name: "Your courses", exact: true })).toBeVisible();
  await expect.poll(async () => (await transitions()).length).toBeGreaterThan(0);
  // Changing page moves its regions but doesn't cross-fade the whole window
  const pageChanges = await transitions();
  expect(pageChanges.some(fadesPage)).toBe(false);
  await page.locator(".ui-as-user").click();
  await page.getByRole("menuitem", { name: "Settings", exact: true }).click();
  const settings = page.getByRole("region", { name: "Account settings", exact: true });
  await expect.poll(async () => (await transitions()).length).toBeGreaterThan(pageChanges.length);
  const opened = (await transitions()).length;
  await settings.getByRole("switch", { name: "Dark mode", exact: true }).click();
  await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
  await expect.poll(async () => (await transitions()).length).toBeGreaterThan(opened);
  // A theme change cross-fades the whole window into the new colours
  const themeChange = (await transitions()).slice(opened);
  expect(themeChange.some(transition => fadesPage(transition) && !transition.dark)).toBe(true);
});
