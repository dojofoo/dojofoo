import { expect, test } from "./fixtures";

// Headless Chrome normally hides scrollbars, concealing the gutter that moves the header.
test.use({ launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] } });

test("site navigation stays aligned across long and short pages and the quote stays inline", async ({ page }) => {
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 1200 });
    const positions: unknown[] = [];
    for (const path of ["/", "/dojos", "/docs"]) {
      await page.goto(path);
      await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
      await page.evaluate(() => document.fonts.ready);
      const box = async (locator: import("@playwright/test").Locator) => {
        const { x, width } = (await locator.boundingBox())!;
        return { x, width };
      };
      const header = page.getByRole("banner");
      positions.push({
        header: await box(header),
        logo: await box(header.getByRole("link", { name: "Dojo.foo home" })),
        action: await box(header.getByRole("link", { name: "Get started", exact: true })),
      });
    }
    expect(positions[1]).toEqual(positions[0]);
    expect(positions[2]).toEqual(positions[0]);
  }
  const quote = page.locator("[data-site-footer] q");
  expect(await quote.evaluate(q => {
    const mark = q.querySelector("svg")!.getBoundingClientRect();
    const range = document.createRange();
    range.setStart(q.lastChild!, 0);
    range.setEnd(q.lastChild!, 1);
    const text = range.getBoundingClientRect();
    return mark.right <= text.left && mark.top >= text.top && mark.bottom <= text.bottom;
  })).toBe(true);
});

test("catalog filters, sort menu and empty state retain their layout outside the app shell", async ({ page }) => {
  await page.goto("/dojos");
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  await page.getByRole("searchbox", { name: "Search courses" }).fill("no-matching-course-for-layout-check");
  // The empty state reads top to bottom: its title, the hint, then the way out
  const title = page.getByText("No courses found", { exact: true });
  const hint = page.getByText(/^Don’t panic/);
  const clear = page.getByRole("button", { name: "Clear filters", exact: true }).last();
  await expect(title).toBeVisible();
  await expect(hint).toBeVisible();
  await expect(clear).toBeVisible();
  const [titleBox, hintBox, clearBox] = await Promise.all([title.boundingBox(), hint.boundingBox(), clear.boundingBox()]);
  expect(hintBox!.y).toBeGreaterThanOrEqual(titleBox!.y + titleBox!.height);
  expect(clearBox!.y).toBeGreaterThanOrEqual(hintBox!.y + hintBox!.height);
  const sort = page.getByRole("button", { name: /^Sort courses:/ });
  await sort.click();
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  // One choice per row, each a comfortable target once the menu has opened
  const boxes = async () => Promise.all((await menu.getByRole("menuitemradio").all()).map(async choice => (await choice.boundingBox())!));
  await expect.poll(async () => Math.min(...(await boxes()).map(box => box.height))).toBeGreaterThanOrEqual(32);
  const choices = await boxes();
  expect(choices.length).toBeGreaterThan(1);
  for (const [index, choice] of choices.entries()) {
    if (index > 0) expect(choice.y).toBeGreaterThanOrEqual(choices[index - 1]!.y + choices[index - 1]!.height);
  }
  await menu.getByRole("menuitemradio", { name: "Newest" }).click();
  await expect(menu).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 });
  // On a phone the sort folds into a small square button that still names the order
  await expect(sort).toHaveAccessibleName("Sort courses: Newest");
  await expect.poll(async () => (await sort.boundingBox())!.width).toBeLessThanOrEqual(44);
  await expect.poll(() => page.getByRole("complementary", { name: "Filters" }).evaluate(el => el.getBoundingClientRect().height)).toBeLessThan(180);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("API examples use themed editor frames, tabs and highlighted code without Monaco", async ({ page }) => {
  const editors: string[] = [];
  page.on("request", request => { if (/monaco|editor-worker|editor-core/i.test(request.url())) editors.push(request.url()); });
  await page.goto("/docs/api/list-courses");
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  const examples = page.getByRole("complementary", { name: "Request and response examples" });
  await expect(examples.getByRole("tab", { name: "cURL", exact: true })).toBeVisible();
  await expect(examples.getByRole("tab", { name: "200", exact: true })).toBeVisible();
  await expect(examples.getByRole("button", { name: "Copy code" }).first()).toBeVisible();
  // Highlighted: the request's code shows in more than one color
  const code = examples.locator("pre").first();
  await expect(code).toContainText("curl -X GET");
  expect(await code.evaluate(pre => new Set([...pre.querySelectorAll("*")]
    .filter(element => element.childElementCount === 0 && element.textContent!.trim())
    .map(element => getComputedStyle(element).color)).size)).toBeGreaterThan(1);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(code).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(editors).toEqual([]);
});
