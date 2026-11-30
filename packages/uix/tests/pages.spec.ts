import { expect, test } from "@playwright/test";

for (const theme of ["dark", "light"]) test(`every active story renders without an error in ${theme}; Dojo pages also take the theme and fit the window`, async ({ page, request }) => {
  const { entries } = await (await request.get("/index.json")).json();
  const ids = Object.keys(entries).filter(id => /^(pages|components|templates)-/.test(id) && entries[id].type === "story");
  // The full catalog takes about one second per story, plus initial loading.
  test.setTimeout(ids.length * 2_000 + 30_000);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  for (const id of ids) {
    await test.step(id, async () => {
      errors.length = 0;
      await page.goto(`/iframe.html?id=${id}&viewMode=story&globals=theme:${theme}`);
      const surface = page.locator("#storybook-root > *").first();
      if (id === "components-molecules-message-queue--empty") await expect(surface).toBeEmpty();
      else await expect(surface).toBeVisible();
      await expect(page.locator(".sb-errordisplay")).not.toBeVisible();
      if (!id.startsWith("pages-dojo--")) return;
      if (theme === "dark") await expect(page.locator("html")).toHaveClass(/\bdark\b/);
      else await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(errors).toEqual([]);
    });
  }
});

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

test("an authoring course link opens that course's own manifest", async ({ page }) => {
  await page.goto("/iframe.html?id=pages-dojo--course-authoring&viewMode=story&args=initialCourse:Advanced%20TypeScript");
  await expect(page.getByRole("button", { name: "Close advanced/dojo.yaml", exact: true })).toBeVisible();
  await expect(page.locator(".view-lines")).toContainText("Advanced TypeScript");
});
