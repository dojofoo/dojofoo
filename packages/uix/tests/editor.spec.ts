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
  await page.setViewportSize({ width: 390, height: 844 });
  const tabs = page.getByRole("tablist", { name: "Lesson files", exact: true });
  const toolbar = page.getByRole("toolbar", { name: "File actions", exact: true });
  await expect(toolbar.getByRole("button", { name: "Undo edit", exact: true })).toBeInViewport({ ratio: 1 });
  await expect(toolbar.getByRole("button", { name: "Reset files", exact: true })).toBeInViewport({ ratio: 1 });
  const [tabBox, actionBox] = await Promise.all([tabs.boundingBox(), toolbar.boundingBox()]);
  expect(actionBox!.y).toBeGreaterThanOrEqual(tabBox!.y + tabBox!.height);
  await page.screenshot({ path: testInfo.outputPath("editor-phone-actions.png") });
});

test("editor marks unsaved edits, saves from the keyboard and keeps read-only files unchanged", async ({ page }) => {
  await page.goto(editorStory);
  const code = page.getByRole("textbox", { name: "Code editor", exact: true });
  await expect(code).toBeVisible({ timeout: 15_000 });
  await code.focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("\n// trial edit");
  await expect(page.getByText("Unsaved edits · ⌘/Ctrl S", { exact: true })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+s");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.goto(`${editorStory}&args=readOnly:true`);
  const readOnly = page.getByRole("textbox", { name: "Code editor", exact: true });
  await readOnly.focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("// forbidden edit");
  await expect(page.locator(".view-lines")).not.toContainText("// forbidden edit");
});

test("run feedback numbers failing lines apart from covered ones, and still marks failures with coverage off", async ({ page }) => {
  for (const coverage of [true, false]) {
    await page.goto(coverage ? editorStory : `${editorStory}&args=coverage:!false`);
    await expect(page.locator(".margin-view-overlays .line-numbers").filter({ hasText: /^9$/ })).toBeVisible();
    // The sample run covers line 8, covers and fails line 9, and doesn't reach line 2
    await expect.poll(async () => {
      const colors = await gutter(page);
      return { covered: colors["8"] !== colors["2"], failed: colors["9"] !== colors["2"] && colors["9"] !== colors["8"] };
    }).toEqual({ covered: coverage, failed: true });
  }
});

// The Storybook language service answers both: the lesson API's hover by default, or the editor's own endpoint
for (const [source, args, endpoint] of [
  ["the lesson's language service", "", "/uix-language/files/solution/hover"],
  ["a documentation endpoint of its own", "&args=documentationUrl:uix-hover", "/uix-hover"],
]) test(`hover shows JSDoc from ${source} with highlighted examples and a reference to open`, async ({ page }) => {
  await page.route(url => url.pathname === "/uix-hover", async route =>
    route.fulfill({ response: await route.fetch({ url: new URL("/uix-language/files/solution/hover", route.request().url()).href }) }));
  await page.goto(editorStory + args);
  const asked = page.waitForRequest(request => new URL(request.url()).pathname === endpoint);
  const declaration = page.locator(".view-lines .view-line").filter({ hasText: "export function positive" });
  await declaration.getByText("positive", { exact: true }).hover();
  expect((await asked).postDataJSON().filePath).toBe("kata.ts");
  const hover = page.getByRole("tooltip").filter({ hasText: "Keep positive readings" });
  await expect(hover).toContainText("A list of measurements.");
  await expect(hover.locator(".monaco-tokenized-source").last()).toContainText("positive");
  const [reference] = await Promise.all([page.waitForEvent("popup"), hover.getByRole("link").click()]);
  await expect(reference).toHaveURL(/developer.mozilla.org/);
  await reference.close();
});

test("learner switches between source and detailed test output, without authoring controls", async ({ page }) => {
  await page.goto("/iframe.html?id=pages-dojo--learner-kata&viewMode=story");
  await page.getByRole("tab", { name: /Test results/ }).click();
  await expect(page.getByRole("region", { name: "Test results", exact: true })).toBeVisible();
  await expect(page.getByText("Sample output from the last check.")).toBeVisible();
  await page.getByRole("tab", { name: "kata.ts", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Code editor", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Show evals", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Close .*kata/ })).toHaveCount(0);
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
