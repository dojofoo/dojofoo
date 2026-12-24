import { apiOrigin, expect, test } from "./fixtures";

const effectVersion = { version: "0.0.6" };

type Marketplace = { data: Array<{ id: string; trendingRank: number; metrics: { installs: number } }> };
type Metrics = { started: number; finished: number; completionRate: number };

test("browses, filters and sorts the catalog, then opens a course and copies its install command", async ({ page, request }) => {
  const oldInstall = new Date(Date.now() - 30 * 24 * 60 * 60_000).toISOString();
  for (const [instanceId, courseId, occurredAt] of [
    ["popular-effect-1", "dojofoo/effect-ts", oldInstall],
    ["popular-effect-2", "dojofoo/effect-ts", oldInstall],
    ["trending-pydantic", "dojofoo/pydantic", new Date().toISOString()],
  ]) {
    const response = await request.post(`${apiOrigin}/api/v1/events`, {
      data: { instanceId, courseId, event: "installed", occurredAt },
    });
    expect(response.status()).toBe(202);
  }

  // The test API is shared by every spec: the expected leaders come from its marketplace as it stands now
  const { data: marketplace } = await (await request.get(`${apiOrigin}/api/v1/marketplace`)).json() as Marketplace;
  const mostInstalled = [...marketplace].sort((left, right) => right.metrics.installs - left.metrics.installs)[0]!.id;
  const trending = [...marketplace].sort((left, right) => left.trendingRank - right.trendingRank)[0]!.id;

  await page.goto("/courses");
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  await expect(page.getByRole("heading", { name: "Find your dojo", level: 1 })).toBeVisible();
  const cards = page.locator("[data-course-grid]").getByRole("link");
  await expect(cards).toHaveCount(marketplace.length);
  await expect(cards.first()).toHaveAttribute("href", `/courses/${mostInstalled}`);
  const sort = page.getByRole("button", { name: /^Sort courses:/ });
  await sort.click();
  await expect(page.getByRole("menuitemradio", { name: "Newest" })).toBeVisible();
  await page.getByRole("menuitemradio", { name: "Newest" }).click();
  await expect(cards.first()).toHaveAttribute("href", "/courses/dojofoo/touch-typing");
  await expect(page.getByRole("menuitemradio", { name: "Newest" })).toBeHidden();
  await sort.click();
  await page.getByRole("menuitemradio", { name: "Trending" }).click();
  await expect(cards.first()).toHaveAttribute("href", `/courses/${trending}`);
  await expect(page.getByRole("menuitemradio", { name: "Trending" })).toBeHidden();

  const languages = page.getByRole("navigation", { name: "Language", exact: true });
  const frameworks = page.getByRole("navigation", { name: "Framework", exact: true });
  await languages.getByRole("button", { name: "Python", exact: true }).click();
  await expect(cards).toHaveCount(2);
  await expect(cards.filter({ hasText: "Effect TS" })).toHaveCount(0);
  await frameworks.getByRole("button", { name: "Pydantic AI", exact: true }).click();
  await expect(cards).toHaveCount(1);
  await expect(cards.filter({ hasText: "Pydantic" })).toBeVisible();
  await frameworks.getByRole("button", { name: "Any", exact: true }).click();
  await languages.getByRole("button", { name: "Any", exact: true }).click();
  const search = page.getByRole("searchbox", { name: "Search courses" });
  await search.fill("no-such-course");
  await expect(cards).toHaveCount(0);
  await page.locator("[data-course-count]").getByRole("button", { name: "Clear filters", exact: true }).click();
  await expect(search).toHaveValue("");
  await expect(cards).toHaveCount(marketplace.length);

  const effectCard = cards.filter({ hasText: "Effect TS" });
  await expect(effectCard).toHaveAttribute("href", "/courses/dojofoo/effect-ts");
  // A modified click opens the course in a new tab and leaves the catalog
  const opened = page.context().waitForEvent("page");
  await effectCard.click({ modifiers: ["ControlOrMeta"] });
  const tab = await opened;
  await expect(tab).toHaveURL(/\/courses\/dojofoo\/effect-ts$/);
  await expect(tab.getByRole("heading", { name: "Effect TS", exact: true })).toBeVisible();
  await tab.close();
  await expect(page).toHaveURL(/\/courses$/);
  await effectCard.click();
  await expect(page).toHaveURL(/\/courses\/dojofoo\/effect-ts$/);
  await expect(page.getByRole("heading", { name: "Effect TS", exact: true })).toBeVisible();
  await expect(page.getByText("Master Effect through 40 hands-on katas.", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "dojofoo/effect-ts", exact: true })).toHaveAttribute("href", "https://github.com/dojofoo/effect-ts");
  await expect(page.getByRole("definition").filter({ hasText: new RegExp(`^v${effectVersion.version.replaceAll(".", "\\.")}$`) })).toBeVisible();
  const copy = page.getByRole("button", { name: "Copy npx dojofoo add dojofoo/effect-ts", exact: true });
  await expect(page.getByText("npx dojofoo add dojofoo/effect-ts", { exact: true })).toBeVisible();
  await page.context().grantPermissions(["clipboard-write"]);
  await copy.click();
  await expect(page.getByRole("button", { name: "Copied", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Course activity" })).toBeVisible();
  // One chart for the lessons: reached and finished, a step each, the axis every fifth, the legend naming both
  const reach = page.getByRole("region", { name: "Lesson by lesson" });
  await expect(reach.getByRole("listitem").filter({ hasText: /^Lesson \d+,/ })).toHaveCount(40);
  const lessons = reach.getByRole("group", { name: /^Lessons/ });
  for (const tick of ["1", "5", "10", "15", "20", "25", "30", "35", "40"]) await expect(lessons.getByText(tick, { exact: true })).toBeVisible();
  await expect(lessons.getByText("2", { exact: true })).toHaveCount(0);
  await expect(reach.getByRole("list", { name: "Legend" })).toHaveText(/Reached\s*Finished/);
  await expect(page.getByRole("heading", { name: "Weekly activity" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "GitHub stars", exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Security audits", exact: true })).toHaveCount(0);
});

test("catalog filters, sort menu and empty state retain their layout outside the app shell", async ({ page }) => {
  await page.goto("/courses");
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

test("reflects install, progress, and completion events", async ({ page, request }) => {
  // The test API is shared by every spec, so this learner is new on every run and the page must move by exactly one
  const instanceId = `playwright-completed-course-${test.info().repeatEachIndex}-${test.info().retry}-${Date.now()}`;
  const metrics = async () => await (await request.get(`${apiOrigin}/api/v1/courses/dojofoo/effect-ts/metrics`)).json() as Metrics;
  const before = await metrics();
  for (const event of [
    // An old install leaves the trending order alone
    { event: "installed", occurredAt: new Date(Date.now() - 30 * 24 * 60 * 60_000).toISOString() },
    { event: "started", kata: "001-lesson" },
    { event: "kata_completed", kata: "001-lesson" },
    { event: "finished", kata: "040-lesson" },
  ]) {
    const response = await request.post(`${apiOrigin}/api/v1/events`, {
      data: { instanceId, courseId: "dojofoo/effect-ts", ...event },
    });
    expect(response.status()).toBe(202);
  }
  const after = await metrics();
  expect(after).toMatchObject({ started: before.started + 1, finished: before.finished + 1 });

  await page.goto("/courses/dojofoo/effect-ts");
  const activity = page.getByRole("region", { name: "Course activity" });
  // Each figure follows its label, and the completion rate follows the finished count
  await expect(activity).toContainText(new RegExp(`Started\\s*${after.started}\\s*In progress`));
  await expect(activity).toContainText(new RegExp(`Finished\\s*${after.finished}\\s*${after.completionRate}% of starts`));
});
