import { expect, test, type Page } from "@playwright/test";
import { capture } from "./probes";

const editorStory = "/iframe.html?id=components-organisms-editor--playground&viewMode=story";

/** The colours of the editor's line numbers, by line */
const gutter = (page: Page) => page.locator(".margin-view-overlays .line-numbers")
  .evaluateAll(numbers => Object.fromEntries(numbers.map(number => [number.textContent!.trim(), getComputedStyle(number).color])));

test("editor keeps edits and undo across highlighted files and test results", async ({ page }, testInfo) => {
  await page.goto(editorStory);
  const code = page.getByRole("textbox", { name: "Code editor", exact: true });
  await expect(code).toBeVisible();
  await code.focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("\n// retained edit");
  await page.getByRole("tab", { name: "kata.test.ts", exact: true }).click();
  await expect(page.locator(".view-lines")).toContainText("expect(positive");
  await page.getByRole("tab", { name: /Test results/ }).click();
  await expect(page.getByRole("region", { name: "Test results", exact: true })).toBeVisible();
  const results = page.getByRole("region", { name: "Test results", exact: true });
  await expect(results.getByRole("grid")).toBeVisible();
  await expect(results.getByRole("columnheader")).toHaveCount(0);
  await expect(results.locator("[aria-expanded]")).toHaveCount(0);
  await expect(results.getByRole("checkbox")).toHaveCount(0);
  await expect(results.getByRole("img", { name: "Passed", exact: true })).toHaveCount(2);
  await expect(results.getByRole("img", { name: "Failed", exact: true })).toHaveCount(1);
  await expect(results.getByRole("img", { name: "Skipped", exact: true })).toHaveCount(1);
  await expect(results.locator("pre.shiki code").first()).toContainText("[3, 8]");
  await expect(results.locator("pre.shiki code").nth(1)).toContainText("[3, 0, 8]");
  await expect(results.locator("pre.shiki code span[style]").first()).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("editor-test-results.png") });
  await page.getByRole("button", { name: "kata.ts:9", exact: true }).click();
  await expect(page.getByRole("tab", { name: /^kata\.ts\b(?!\.)/ }).first()).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".margin-view-overlays .line-numbers").filter({ hasText: /^9$/ })).toBeVisible();
  await expect(page.locator(".view-lines")).toContainText("// retained edit");
  await page.getByRole("button", { name: "Undo edit" }).click();
  await expect(page.locator(".view-lines")).not.toContainText("// retained edit");
  await page.getByRole("button", { name: "Highlight lines" }).click();
  // Covered and failed lines number in their own colours, apart from lines the run didn't reach
  const colors = await gutter(page);
  expect(new Set([colors["2"], colors["8"], colors["9"]]).size).toBe(3);
  await page.setViewportSize({ width: 390, height: 844 });
  const tabs = page.getByRole("tablist", { name: "Lesson files", exact: true });
  const toolbar = page.getByRole("toolbar", { name: "File actions", exact: true });
  await expect(toolbar.getByRole("button", { name: "Undo edit", exact: true })).toBeInViewport({ ratio: 1 });
  await expect(toolbar.getByRole("button", { name: "Reset files", exact: true })).toBeInViewport({ ratio: 1 });
  const [tabBox, actionBox] = await Promise.all([tabs.boundingBox(), toolbar.boundingBox()]);
  expect(actionBox!.y).toBeGreaterThanOrEqual(tabBox!.y + tabBox!.height);
  await page.screenshot({ path: testInfo.outputPath("editor-phone-actions.png") });
});

test("JSDoc works without supplying a documentation endpoint", async ({ page }) => {
  await page.goto(editorStory);
  const declaration = page.locator(".view-lines .view-line").filter({ hasText: "export function positive" });
  await declaration.getByText("positive", { exact: true }).hover();
  const hover = page.getByRole("tooltip").filter({ hasText: "Keep positive readings" });
  await expect(hover).toContainText("A list of measurements.");
  await expect(hover.locator(".monaco-tokenized-source").last()).toContainText("positive");
  await expect(hover.getByRole("link")).toHaveAttribute("data-href", /developer.mozilla.org/);
});

test("learner switches between source and detailed test output", async ({ page }) => {
  await page.goto("/iframe.html?id=pages-dojo--learner-kata&viewMode=story");
  await page.getByRole("tab", { name: /Test results/ }).click();
  await expect(page.getByRole("region", { name: "Test results", exact: true })).toBeVisible();
  await expect(page.getByText("Sample output from the last check.")).toBeVisible();
  await page.getByRole("tab", { name: "kata.ts", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Code editor", exact: true })).toBeVisible();
});

test("TypeScript diagnostics and completion follow edits", async ({ page }) => {
  await page.goto(editorStory);
  const code = page.getByRole("textbox", { name: "Code editor", exact: true });
  await code.focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("\nconst wrong: string = 1;\nconst readings = [1, 2];\n");
  await expect(page.locator(".squiggly-error").first()).toBeVisible();
  await page.keyboard.type("readings.");
  await expect(page.locator(".suggest-widget.visible")).toContainText("filter");
});

for (const mode of ["light", "dark"]) test(`test output follows the window theme in ${mode}`, async ({ page }, testInfo) => {
  await page.goto(`${editorStory}&globals=theme:${mode}`);
  await page.getByRole("tab", { name: /Test results/ }).click();
  const results = page.getByRole("region", { name: "Test results", exact: true });
  // The output is drawn in the editor window's own colour: the empty end of the tab strip and the output's corner match
  const tabs = (await page.getByRole("tablist", { name: "Lesson files", exact: true }).boundingBox())!;
  const output = (await results.boundingBox())!;
  const pixel = await capture(page, { x: 0, y: 0, width: 1440, height: 900 });
  expect(pixel(output.x + output.width - 3, output.y + output.height - 3)).toEqual(pixel(tabs.x + tabs.width - 3, tabs.y + tabs.height / 2));
  await expect(results.getByRole("img", { name: "Skipped", exact: true })).toBeVisible();
  await expect(results.locator("pre.shiki").first()).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath(`test-results-${mode}.png`) });
});
