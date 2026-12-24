import { expect, test } from "./fixtures";

// Headless Chrome normally hides scrollbars, concealing the gutter that moves the header.
test.use({ launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] } });

test("every page shares one site header, aligned across long and short pages, and the footer quote stays inline", async ({ page }) => {
  for (const path of ["/", "/courses", "/docs", "/courses/dojofoo/effect-ts"]) {
    await page.goto(path);
    const navigation = page.locator("[data-site-navigation]");
    await expect(navigation.getByRole("link", { name: "Dojo.foo home" })).toHaveAttribute("href", "/");
    await expect(navigation.getByRole("link", { name: "Courses", exact: true })).toHaveAttribute("href", "/courses");
    await expect(navigation.getByRole("link", { name: "Help", exact: true })).toHaveAttribute("href", "/docs");
    await expect(navigation.getByRole("button", { name: /^Search (courses|docs)$/ })).toBeVisible();
    await expect(page.locator("footer").getByRole("link", { name: "GitHub", exact: true })).toHaveAttribute("href", "https://github.com/dojofoo/dojofoo");
  }
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 1200 });
    const positions: unknown[] = [];
    for (const path of ["/", "/courses", "/docs"]) {
      await page.goto(path);
      await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
      await page.evaluate(() => document.fonts.ready);
      const box = async (locator: import("@playwright/test").Locator) => {
        const { x, width, height } = (await locator.boundingBox())!;
        return { x, width, height };
      };
      const header = page.getByRole("banner");
      positions.push({
        header: await box(header),
        navigation: await box(page.locator("[data-site-navigation]")),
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

test("sets the site's text in Inter and code in Iosevka", async ({ page }) => {
  for (const path of ["/", "/courses", "/courses/dojofoo/effect-ts"]) {
    await page.goto(path);
    await expect(page.locator("[data-site-shell]"), path).toHaveCSS("font-family", /Inter/);
    await expect(page.locator("[data-site-navigation]"), path).toHaveCSS("font-family", /Inter/);
    if (path === "/") await expect(page.locator("h1")).toHaveCSS("font-family", /Inter/);
  }
  await page.goto("/docs");
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  await expect(page.locator("[data-site-navigation]")).toHaveCSS("font-family", /Inter/);
  await expect(page.getByRole("heading", { name: "Usage", level: 1 })).toHaveCSS("font-family", /Inter/);
  await expect(page.getByText("Dojo.foo turns your coding agent into a teacher.", { exact: false })).toHaveCSS("font-family", /Inter/);
  await expect(page.locator("pre").first()).toHaveCSS("font-family", /Iosevka/);
  await expect(page.getByRole("navigation", { name: "More pages", exact: true }).getByRole("link").first()).toHaveCSS("font-family", /Inter/);
  expect(await page.getByRole("article").getByRole("listitem").first().evaluate((element) =>
    getComputedStyle(element, "::marker").fontFamily,
  )).toMatch(/Inter/);
  // A quoted rule in a real page's prose
  await page.goto("/docs/courses/effect-ts");
  await expect(page.getByRole("article").getByRole("blockquote").first()).toHaveCSS("font-family", /Inter/);
});
