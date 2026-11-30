import { expect, fakeThirdParties, test } from "./fixtures";

test("the landing preview works without JavaScript and loads no editor or docs font", async ({ browser, page, baseURL }) => {
  const staticContext = await browser.newContext({ javaScriptEnabled: false, baseURL });
  await fakeThirdParties(staticContext);
  const staticPage = await staticContext.newPage();
  await staticPage.goto("/");
  const illustration = staticPage.locator("[data-learning-illustration]");
  await expect(illustration).toBeVisible();
  const desktopBackground = await illustration.evaluate(el => getComputedStyle(el).backgroundImage);
  expect(desktopBackground).toContain("dark-desktop");
  // A background must load and decode, not merely have a CSS declaration.
  const asset = desktopBackground.match(/url\("?([^"\)]+)"?\)/)?.[1];
  expect(asset).toBeTruthy();
  expect((await staticPage.request.get(asset!)).ok()).toBe(true);
  const frame = staticPage.locator("[data-app-preview-frame]");
  const desktop = await frame.boundingBox();
  expect(desktop!.width / desktop!.height).toBeCloseTo(16 / 9, 2);
  await staticPage.setViewportSize({ width: 390, height: 844 });
  await expect(illustration).toHaveCSS("background-image", /dark-phone/);
  const mobile = await frame.boundingBox();
  expect(mobile!.width / mobile!.height).toBeCloseTo(5 / 8, 2);
  // The FAQ the page shows is the FAQ its structured data names, both in the server's HTML
  const faq = JSON.parse(await staticPage.locator('script[type="application/ld+json"]').first().textContent() ?? "{}")["@graph"].find((node: {"@type": string}) => node["@type"] === "FAQPage");
  const displayed = await staticPage.locator("[data-faq-item]").evaluateAll(items => items.map(item => ({
    question: item.querySelector("[data-faq-trigger]")?.textContent,
    answer: item.querySelector("[data-faq-answer] p")?.textContent,
  })));
  expect(displayed).toEqual(faq.mainEntity.map((item: { name: string; acceptedAnswer: { text: string } }) => ({ question: item.name, answer: item.acceptedAnswer.text })));
  await staticContext.close();

  const errors: string[] = [];
  const expensiveRequests: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => {
    if (/monaco|editor-worker|editor-core|iosevka|docs-page-content|comparison-page-content|masterclass/i.test(request.url())
      || (request.resourceType() === "font" && /inter-latin-opsz/i.test(request.url()))) expensiveRequests.push(request.url());
  });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("list", { name: "Agents Dojo works with" }).getByRole("img")).toHaveCount(3);
  await page.waitForLoadState("networkidle");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.locator("[data-learning-illustration] canvas, [data-learning-illustration] button, [data-learning-illustration] pre")).toHaveCount(0);
  expect(expensiveRequests).toEqual([]);
  expect(errors).toEqual([]);
  const preview = page.getByRole("img", { name: /^Inside a course:/ });
  expect(await preview.ariaSnapshot()).not.toContain("button");
  await page.setViewportSize({ width: 1280, height: 720 });
  // The theme control picks the preview's picture: dark, then system (light here), then light, then dark again
  await page.emulateMedia({ colorScheme: "light" });
  const theme = page.locator("footer").getByRole("button", { name: /^Theme:/ });
  await expect(theme).toHaveAccessibleName(/^Theme: dark/);
  await theme.click();
  await expect(theme).toHaveAccessibleName(/^Theme: system/);
  await expect(page.locator("[data-learning-illustration]")).toHaveCSS("background-image", /light-desktop/);
  await theme.click();
  await theme.click();
  await expect(theme).toHaveAccessibleName(/^Theme: dark/);
  await expect(page.locator("[data-learning-illustration]")).toHaveCSS("background-image", /dark-desktop/);
});

test("agent logos expose one named image and use external SVG assets", async ({ page }) => {
  await page.clock.install();
  const svgAssets = new Set<string>();
  page.on("response", response => {
    if (/\/assets\/.+\.svg/.test(new URL(response.url()).pathname) && response.headers()["content-type"]?.includes("image/svg+xml")) svgAssets.add(response.url());
  });
  await page.goto("/");
  const logos = page.getByRole("list", { name: "Agents Dojo works with" }).getByRole("img");
  await expect(logos).toHaveCount(5);
  const client = await page.context().newCDPSession(page);
  const { nodes } = await client.send("Accessibility.getFullAXTree");
  expect(nodes.filter(node => !node.ignored && node.role?.value === "image" && !node.name?.value)).toEqual([]);
  for (const logo of await logos.all()) await expect(logo).toHaveAccessibleName(/\S/);
  // The marks are drawn from SVG files the browser fetches
  await expect.poll(() => svgAssets.size).toBeGreaterThanOrEqual(5);
});

test("loading the brand font keeps the mobile preview in place", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 823 });
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/inter-latin-*-normal*.woff2", async route => {
    await waiting;
    await route.continue();
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect.poll(() => page.evaluate(() => document.fonts.status)).toBe("loading");
  const preview = page.locator("[data-app-preview-frame]");
  const before = await preview.boundingBox();
  release();
  await page.evaluate(() => document.fonts.ready);
  const after = await preview.boundingBox();
  expect(Math.abs(after!.y - before!.y)).toBeLessThanOrEqual(1);
});
