import { expect, test } from "@playwright/test";
import { fadesPage, painted, recordViewTransitions } from "./probes";

test("website stories retain theme preference across navigation with the same native fades", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
  const transitions = await recordViewTransitions(page);
  // Whether each whole-window cross-fade so far ended dark or light
  const fades = async () => (await transitions()).filter(fadesPage).map(transition => transition.dark ? "dark" : "light");
  await page.goto("/iframe.html?id=docs-documentation--cli&viewMode=story&globals=theme:dark");
  const toggle = page.locator("footer").getByRole("button", { name: /^Theme:/ });
  await expect(toggle).toHaveAccessibleName(/^Theme: dark/);
  await toggle.click();
  await expect(toggle).toHaveAccessibleName(/^Theme: system/);
  await expect.poll(fades).toEqual(["light"]);
  await page.getByRole("navigation", { name: "Site", exact: true }).getByRole("link", { name: "Courses", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Find your dojo", exact: true })).toBeVisible();
  await expect(toggle).toHaveAccessibleName(/^Theme: system/);
  await toggle.click();
  await expect(toggle).toHaveAccessibleName(/^Theme: light/);
  await toggle.click();
  await expect(toggle).toHaveAccessibleName(/^Theme: dark/);
  // System to light changes nothing to see, so no fade; light to dark fades once more
  await expect.poll(fades).toEqual(["light", "dark"]);
});

test("mobile documentation stories fold the pages into the menu and the outline into a bar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/iframe.html?id=docs-documentation--cli&viewMode=story");
  await expect(page.getByRole("button", { name: "Menu", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  const navigation = page.getByRole("complementary", { name: "Menu", exact: true });
  await navigation.getByRole("link", { name: "Quickstart", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Quickstart", exact: true })).toBeVisible();
  await expect(navigation).toBeHidden();
  const outlineToggle = page.getByRole("button", { name: "On this page", exact: true });
  await outlineToggle.click();
  const outline = page.locator(`#${await outlineToggle.getAttribute("aria-controls")}`);
  const first = outline.getByRole("link").first();
  await first.click();
  await expect(outlineToggle).toHaveAttribute("aria-expanded", "false");
  await expect.poll(() => painted(first)).toBe(false);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
