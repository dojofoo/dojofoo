import { expect, test } from "./fixtures";

test("docs hydrate and search opens", async ({ page }) => {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });

  await page.goto("/docs");
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  await expect(page.getByRole("heading", { name: "Usage", level: 1 })).toHaveCSS("font-family", /Inter/);
  await expect(page.getByText("Dojo.foo turns your coding agent into a teacher.", { exact: false })).toHaveCSS("font-family", /Inter/);
  await expect(page.locator("pre").first()).toHaveCSS("font-family", /Iosevka/);
  const footerItem = page.getByRole("navigation", { name: "More pages", exact: true }).getByRole("link").first();
  await expect(footerItem).toBeVisible();
  await expect(footerItem).toHaveCSS("font-family", /Inter/);
  // Scrolled, the page list stays below the sticky header
  await page.evaluate(() => window.scrollTo(0, 200));
  await expect.poll(async () => {
    const [header, sidebar] = await Promise.all([page.getByRole("banner").boundingBox(), page.getByRole("complementary", { name: "Pages", exact: true }).boundingBox()]);
    return sidebar!.y >= header!.y + header!.height - 1;
  }).toBe(true);
  expect(await page.getByRole("article").getByRole("listitem").first().evaluate((element) =>
    getComputedStyle(element, "::marker").fontFamily,
  )).toMatch(/Inter/);
  await expect(page.getByRole("navigation", { name: "Documentation", exact: true }).getByRole("link", { name: "Dojos", exact: true })).toHaveCount(0);
  await page.locator("[data-site-navigation]").getByRole("button", { name: "Search docs" }).click();

  await expect(page.getByRole("dialog")).toBeVisible();
  const searchInput = page.getByRole("combobox", { name: "Search docs" });
  await expect(searchInput).toBeVisible();
  await searchInput.fill("installation");
  await expect(page.getByRole("option", { name: /Installation/i }).first()).toBeVisible();
  await searchInput.fill("dojofoo ui");
  await expect(page.getByRole("option", { name: /npx dojofoo ui/i }).first()).toBeVisible();
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);

  await page.goto("/docs/commands/ui");
  await expect(page.getByText("https://dojo.localhost", { exact: true })).toBeVisible();

  await page.goto("/docs/api");
  await expect(page.getByRole("heading", { name: "API", level: 1 })).toBeVisible();
  await expect(page.getByText("https://dojo.foo/api/v1", { exact: true })).toBeVisible();

  // A quoted rule in a real page's prose
  await page.goto("/dojos/effect-ts");
  await expect(page.getByRole("article").getByRole("blockquote").first()).toHaveCSS("font-family", /Inter/);
});
