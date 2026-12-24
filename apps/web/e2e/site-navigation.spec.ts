import { expect, test } from "./fixtures";

test("site links navigate within one document from the home page to a course and into the docs, with Back and Forward", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  // Survives only while the browser stays on the same document
  await page.evaluate(() => { document.documentElement.dataset.navigationProbe = "same-document"; });
  const initialHistory = await page.evaluate(() => history.length);
  const header = page.locator("[data-site-navigation]");
  await header.getByRole("link", { name: "Courses", exact: true }).click();
  await expect(page).toHaveURL(/\/courses$/);
  await expect(page.getByRole("heading", { name: "Find your dojo", exact: true })).toBeVisible();
  expect(await page.evaluate(() => history.length)).toBe(initialHistory + 1);
  await page.locator("[data-course-grid]").getByRole("link", { name: /^Effect TS/ }).click();
  await expect(page).toHaveURL(/\/courses\/dojofoo\/effect-ts$/);
  await expect(page.getByRole("heading", { name: "Effect TS", exact: true })).toBeVisible();
  expect(await page.evaluate(() => history.length)).toBe(initialHistory + 2);
  await page.goBack();
  await expect(page).toHaveURL(/\/courses$/);
  await page.goForward();
  await expect(page).toHaveURL(/\/courses\/dojofoo\/effect-ts$/);
  await header.getByRole("link", { name: "Help", exact: true }).click();
  await expect(page).toHaveURL(/\/docs$/);
  await page.getByRole("complementary", { name: "Pages", exact: true }).getByRole("link", { name: "Quickstart", exact: true }).click();
  await expect(page).toHaveURL(/\/docs\/quickstart$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/docs$/);
  await expect(page.locator("html")).toHaveAttribute("data-navigation-probe", "same-document");
  expect(errors).toEqual([]);
});

test("missing courses keep their 404 status inside the shared website frame", async ({ page }) => {
  const response = await page.goto("/courses/dojofoo/no-such-course");
  expect(response?.status()).toBe(404);
  await expect(page.locator("[data-site-shell]")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Page not found", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to docs", exact: true })).toHaveAttribute("href", "/docs");
  await page.getByRole("link", { name: "Back to docs", exact: true }).click();
  await expect(page).toHaveURL(/\/docs$/);
  await expect(page.getByRole("heading", { name: "Usage", exact: true })).toBeVisible();
});


test("the comparison page loads its own presentation and preserves navigation", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/vs/masterclass", { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "A craft is best learned from a master", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "What MasterClass does well", exact: true })).toBeVisible();
  await page.locator("[data-site-navigation]").getByRole("link", { name: "Dojo.foo home" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "You can only fight the way you practice" })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/vs\/masterclass$/);
  await expect(page.getByRole("heading", { name: "A craft is best learned from a master", exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
