import { expect, test } from "@playwright/test";
import { cornerInset } from "./probes";

const pages = ["installation-setup", "learner-intro", "learner-kata", "learner-slides", "course-authoring", "course-authoring-evaluation", "certificates", "explore", "settings", "content-window-settings"];


for (const theme of ["dark", "light"]) {
  test(`featured course corners stay rounded across every layer in ${theme}`, async ({ page }) => {
    await page.goto(`/iframe.html?id=pages-dojo--explore&viewMode=story&globals=theme:${theme}`);
    await expect(page.getByRole("list", { name: "Featuring" })).toBeVisible({ timeout: 15_000 });
    // The card's front face covers it; no layer inside pokes into its rounded corners
    const card = page.getByRole("list", { name: "Featuring" }).getByRole("listitem").first().getByRole("button", { name: /show details/ });
    for (const corner of ["top-left", "top-right", "bottom-left", "bottom-right"] as const) expect(await cornerInset(card, corner), corner).toBeGreaterThan(0);
  });

  for (const name of pages) test(`${name} mounts in ${theme}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`/iframe.html?id=pages-dojo--${name}&viewMode=story&globals=theme:${theme}`);
    await expect(page.locator("#storybook-root").locator(".ui-as")).toBeVisible({ timeout: 15_000 });
    if (theme === "dark") await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    else await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
    await expect(page.locator("#storybook-root")).not.toHaveText("");
    await expect(page.locator(".sb-errordisplay")).not.toBeVisible();
    if (name === "learner-kata") {
      await expect(page.getByRole("textbox", { name: "Code editor", exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Show evals", exact: true })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /^Close .*kata/ })).toHaveCount(0);
    }
    if (name === "learner-slides") {
      await expect(page.getByTitle("Objects · Slidev")).toHaveAttribute("src", "/slides/index.html?embedded=true");
      await expect(page.frameLocator('iframe[title="Objects · Slidev"]').getByRole("heading", { name: "One pass, one useful value", exact: true })).toBeVisible();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
}

test("Explore keeps installation in the Pages controller after sharing its presentation", async ({ page }) => {
  await page.goto("/iframe.html?id=pages-dojo--explore&viewMode=story");
  const card = page.locator('.lj-directory .ui-card[aria-label="Async JavaScript"]');
  await card.getByRole("button", { name: "Install Async JavaScript", exact: true }).click();
  await expect(card.getByText("Installing…", { exact: true })).toBeVisible();
  await expect(card.getByText("Installed", { exact: true })).toBeVisible();
  await expect(card.getByRole("button", { name: "Install Async JavaScript", exact: true })).toHaveCount(0);
});

test("authoring opens, edits, saves and closes files while the conversation stays", async ({ page }) => {
  await page.goto("/iframe.html?id=pages-dojo--course-authoring&viewMode=story&embed=true");
  await page.locator("#storybook-root .ui-as").waitFor();
  await expect(page.getByRole("tab", { name: "dojo.yaml", exact: true })).toBeVisible();
  const code = page.getByRole("textbox", { name: "Code editor", exact: true });
  await code.focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("\n# saved preview edit");
  await expect(page.getByRole("tab", { name: /dojo.yaml.*unsaved changes/ })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+s");
  await expect(page.getByRole("tab", { name: "dojo.yaml", exact: true })).toBeVisible();
  await expect(page.locator(".view-lines")).toContainText("# saved preview edit");
  const course = page.getByRole("navigation", { name: "Main menu" }).getByRole("button", { name: "Everyday TypeScript", exact: true });
  if (await course.getAttribute("aria-expanded") !== "true") await course.click();
  await page.getByRole("button", { name: "DOJO.md", exact: true }).first().click();
  const guidance = page.getByRole("tab", { name: "DOJO.md", exact: true });
  await expect(guidance).toBeVisible();
  await guidance.press("Alt+ArrowLeft");
  await expect(page.getByRole("tab").first()).toHaveText("DOJO.md");
  await page.getByRole("button", { name: "Close dojo.yaml", exact: true }).click();
  await expect(page.getByRole("tab", { name: "dojo.yaml", exact: true })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Course conversation", exact: true })).toBeVisible();
});

test("authoring file search keeps lesson context visible on a phone", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/iframe.html?id=pages-dojo--course-authoring&viewMode=story&embed=true");
  await page.locator("#storybook-root .ui-as").waitFor();
  await expect(page.getByRole("tab", { name: "dojo.yaml", exact: true })).toBeVisible();
  await page.keyboard.press("Alt+k");
  const palette = page.getByRole("dialog", { name: "Command menu", exact: true });
  await palette.getByRole("combobox").fill("SENSEI.md");
  await expect(palette.getByRole("group", { name: "Files", exact: true }).getByRole("option")).toHaveCount(3);
  await expect(palette.getByText("Largest number", { exact: true })).toBeVisible();
  await expect(palette.getByText("Positive numbers", { exact: true })).toBeVisible();
  await expect(palette.getByText("Narrowing shapes", { exact: true })).toBeVisible();
  await expect(palette).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: info.outputPath("authoring-file-context-phone.png"), animations: "disabled" });
  await palette.getByRole("option").filter({ hasText: "Positive numbers" }).click();
  await page.getByRole("textbox", { name: "Code editor", exact: true }).waitFor();
  await expect(page.locator(".view-lines")).toContainText("Keep the positive ones");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("editor marks unsaved edits, saves from the keyboard and keeps read-only files unchanged", async ({ page }) => {
  await page.goto("/iframe.html?id=components-organisms-editor--playground&viewMode=story");
  const code = page.getByRole("textbox", { name: "Code editor", exact: true });
  await expect(code).toBeVisible({ timeout: 15_000 });
  await code.focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("\n// trial edit");
  await expect(page.getByText("Unsaved edits · ⌘/Ctrl S", { exact: true })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+s");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.goto("/iframe.html?id=components-organisms-editor--playground&viewMode=story&args=readOnly:true");
  const readOnly = page.getByRole("textbox", { name: "Code editor", exact: true });
  await readOnly.focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("// forbidden edit");
  await expect(page.locator(".view-lines")).not.toContainText("// forbidden edit");
});

test("documentation uses the language API, highlighted examples and reference links", async ({ page }) => {
  let requested = false;
  await page.route(url => url.pathname === "/uix-hover", async route => {
    requested = true;
    const body = route.request().postDataJSON();
    expect(body.filePath).toBe("kata.ts");
    const from = body.code.indexOf("positive", body.code.indexOf("export function"));
    await route.fulfill({ json: {
      from, to: from + 8, signature: "function positive(readings: number[]): number[]",
      documentation: "Keep **positive** readings. The input stays unchanged.",
      tags: [
        { name: "example", text: "positive([3, -1]);" },
        { name: "param", text: "readings - A list of measurements." },
        { name: "see", text: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/filter" },
      ],
    } });
  });
  await page.goto("/iframe.html?id=components-organisms-editor--playground&viewMode=story&args=documentationUrl:uix-hover");
  const declaration = page.locator(".view-lines .view-line").filter({ hasText: "export function positive" });
  await declaration.getByText("positive", { exact: true }).hover();
  const hover = page.getByRole("tooltip").filter({ hasText: "The input stays unchanged." });
  await expect(hover).toContainText("The input stays unchanged.");
  await expect(hover.locator(".monaco-tokenized-source").last()).toContainText("positive");
  const [reference] = await Promise.all([
    page.waitForEvent("popup"),
    hover.getByRole("link").click(),
  ]);
  await expect(reference).toHaveURL(/developer.mozilla.org/);
  await reference.close();
  expect(requested).toBe(true);
});

test("button corners are rounded", async ({ page }) => {
  await page.goto("/iframe.html?id=components-atoms-button--default&viewMode=story");
  const button = page.getByRole("button", { name: "Continue", exact: true });
  await expect(button).toBeVisible();
  for (const corner of ["top-left", "bottom-right"] as const) expect(await cornerInset(button, corner), corner).toBeGreaterThan(0);
});

test("an authoring course link opens that course's own manifest", async ({ page }) => {
  await page.goto("/iframe.html?id=pages-dojo--course-authoring&viewMode=story&args=initialCourse:Advanced%20TypeScript");
  await expect(page.getByRole("button", { name: "Close advanced/dojo.yaml", exact: true })).toBeVisible();
  await expect(page.locator(".view-lines")).toContainText("Advanced TypeScript");
});
