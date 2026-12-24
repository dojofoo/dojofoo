import { expect, test } from "./fixtures";

test("the shared palette searches docs and marketplace courses and opens results", async ({ page }) => {
  const errors: string[] = [];
  const consoleErrors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") consoleErrors.push(message.text()); });
  await page.goto("/docs");
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  const palette = page.getByRole("dialog");
  await page.locator("[data-site-navigation]").getByRole("button", { name: "Search docs", exact: true }).click();
  await expect(palette).toBeVisible();
  const input = palette.getByRole("combobox");
  await expect(input).toBeFocused();
  await expect(input).toHaveAccessibleName("Search docs");
  await expect(palette.getByRole("tab", { name: "Docs", exact: true })).toHaveAttribute("aria-selected", "true");
  await input.fill("installation");
  await expect(palette.getByRole("option").first()).toContainText("Installation");
  await input.fill("dojofoo ui");
  await expect(palette.getByRole("option", { name: /npx dojofoo ui/i }).first()).toBeVisible();
  expect(consoleErrors).toEqual([]);
  await palette.getByRole("tab", { name: "Courses", exact: true }).click();
  await input.fill("effect");
  await expect(palette.getByRole("option", { name: /Effect TS/ })).toBeVisible();
  await input.press("Enter");
  await expect(page).toHaveURL(/\/courses\/dojofoo\/effect-ts/);
  await expect(page.getByRole("heading", { name: "Effect TS", exact: true })).toBeVisible();
  await expect(palette).toHaveCount(0);
  await page.getByRole("button", { name: "Search courses", exact: true }).first().click();
  await expect(palette.getByRole("tab", { name: "Courses", exact: true })).toHaveAttribute("aria-selected", "true");
  await input.fill("zzzz-no-match");
  await expect(palette.getByRole("status")).toHaveText("No courses found.");
  await input.press("Escape");
  await expect(input).toHaveValue("");
  await input.press("Escape");
  await expect(palette).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the keyboard shortcut opens one palette on the home, catalog and course pages", async ({ page }) => {
  for (const path of ["/", "/courses", "/courses/dojofoo/effect-ts"]) {
    await page.goto(path);
    await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
    await page.keyboard.press("ControlOrMeta+k");
    const palette = page.getByRole("dialog");
    await expect(palette, path).toHaveCount(1);
    await expect(palette.getByRole("combobox"), path).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(palette, path).toHaveCount(0);
  }
});
