import { expect, test } from "./fixtures";
import { AGENT_PROMPT } from "../src/components/install-prompt";

test("native documentation uses UIX while the host keeps URLs, content and browser history", async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
      writeText: async (text: string) => { document.documentElement.dataset.copiedMarkdown = text; },
    } });
  });
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/docs");
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  const tree = page.getByRole("complementary", { name: "Pages", exact: true });
  await expect(tree).toBeVisible();
  await expect(page.getByRole("heading", { name: "Usage", exact: true })).toBeVisible();
  // Survives only while the browser stays on the same document
  await page.evaluate(() => { document.documentElement.dataset.navigationProbe = "same-document"; });
  await expect(tree.getByRole("link", { name: "Quickstart", exact: true })).toHaveAttribute("href", "/docs/quickstart");
  // Hold the next page's data, whatever the router fetches it with, to see what shows meanwhile
  let resumeNavigation!: () => void;
  let navigationStarted!: () => void;
  const heldResponse = new Promise<void>(resolve => { resumeNavigation = resolve; });
  const started = new Promise<void>(resolve => { navigationStarted = resolve; });
  let held = false;
  const origin = new URL(page.url()).origin;
  await page.route("**/*", async route => {
    const request = route.request();
    if (!held && ["fetch", "xhr"].includes(request.resourceType()) && new URL(request.url()).origin === origin) {
      held = true;
      navigationStarted();
      await heldResponse;
    }
    await route.continue();
  });
  await tree.getByRole("link", { name: "Quickstart", exact: true }).click();
  await started;
  try {
    expect(await page.getByRole("heading", { name: "Usage", exact: true }).count()).toBe(1);
    expect(await page.getByRole("heading", { name: "Quickstart", exact: true }).count()).toBe(0);
  } finally { resumeNavigation(); }
  await page.unrouteAll({ behavior: "wait" });
  await expect(page).toHaveURL(/\/docs\/quickstart$/);
  await expect(page.getByRole("heading", { name: "Quickstart", exact: true })).toBeVisible();
  const article = page.getByRole("article");
  await expect(article).toContainText("npx dojofoo");
  await expect(page.locator("html")).toHaveAttribute("data-navigation-probe", "same-document");
  await expect(tree).toBeVisible();
  await page.getByRole("button", { name: "Copy Markdown", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-copied-markdown", /# Quickstart[\s\S]*npx dojofoo/);
  // Each section heading links to itself, and the outline jumps there
  const headingLink = article.getByRole("heading", { level: 2 }).first().getByRole("link");
  const anchor = await headingLink.getAttribute("href");
  expect(anchor).toMatch(/^#./);
  await page.getByRole("navigation", { name: "On this page", exact: true }).getByRole("link", { name: (await headingLink.textContent())!, exact: true }).click();
  await expect.poll(() => new URL(page.url()).hash).toBe(anchor);
  await page.goBack();
  await expect(page).toHaveURL(/\/docs\/quickstart$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/docs$/);
  await expect(page.getByRole("heading", { name: "Usage", exact: true })).toBeInViewport();
  const opened = page.context().waitForEvent("page");
  await tree.getByRole("link", { name: "Installation", exact: true }).click({ modifiers: ["ControlOrMeta"] });
  const tab = await opened;
  await expect(tab).toHaveURL(/\/docs\/installation$/);
  await expect(tab.getByRole("heading", { name: "Installation", exact: true })).toBeVisible();
  await tab.close();
  await page.screenshot({ path: testInfo.outputPath("uix-docs-desktop.png"), animations: "disabled" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/docs");
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("uix-docs-mobile.png"), animations: "disabled" });
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(page.getByRole("complementary", { name: "Menu", exact: true }).getByRole("link", { name: "Quickstart", exact: true })).toBeVisible();
  await page.getByRole("complementary", { name: "Menu", exact: true }).getByRole("link", { name: "Quickstart", exact: true }).click();
  await expect(page).toHaveURL(/\/docs\/quickstart$/);
  await expect(page.getByRole("heading", { name: "Quickstart", exact: true })).toBeInViewport();
  expect(errors).toEqual([]);
});

test("Markdown endpoints preserve real content and return 404 for missing pages", async ({ request }) => {
  const usage = await request.get("/docs.md");
  expect(usage.status()).toBe(200);
  expect(usage.headers()["content-type"]).toContain("text/markdown");
  expect(usage.headers()["link"]).toBe('</llms.txt>; rel="describedby"');
  expect(await usage.text()).toContain("# Usage");
  expect((await request.get("/docs/no-such-page.md")).status()).toBe(404);
  // The former address still leads there
  const former = await request.get("/llms.mdx/docs/docs/index.mdx", { maxRedirects: 0 });
  expect(former.status()).toBe(301);
  expect(new URL(former.headers()["location"]).pathname).toBe("/docs.md");
  expect((await request.get("/llms.mdx/docs/no-such-page/index.mdx")).status()).toBe(404);
});

test("a docs page links its Markdown, which an agent can also ask for", async ({ page, request }) => {
  await page.goto("/docs/quickstart");
  await expect(page.locator('link[rel="alternate"][type="text/markdown"]')).toHaveAttribute("href", "/docs/quickstart.md");
  await expect(page.locator('link[rel="describedby"]')).toHaveAttribute("href", "/llms.txt");
  const asked = await request.get("/docs/quickstart", { headers: { accept: "text/markdown" }, maxRedirects: 0 });
  expect(asked.status()).toBe(307);
  expect(asked.headers()["location"]).toBe("/docs/quickstart.md");
  expect((await request.get("/docs/quickstart", { headers: { accept: "text/html,*/*;q=0.8" } })).headers()["content-type"]).toContain("text/html");
});


test("documentation sections and legacy dojo-document links keep their real compiled pages", async ({ page }) => {
  for (const [path, title] of [["/authoring", "Authoring"], ["/developers", "Developers"], ["/docs/api", "API"], ["/dojos/effect-ts", "Effect-TS"]]) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("complementary", { name: "Pages", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: title, exact: true, level: 1 })).toBeVisible();
    if (path === "/dojos/effect-ts") {
      await expect(page.getByRole("complementary", { name: "Pages", exact: true }).getByRole("link", { name: "Overview", exact: true })).toHaveAttribute("href", "/dojos");
      await expect(page.getByRole("navigation", { name: "More pages", exact: true }).locator('a[href="/dojos/pydantic-agents"]')).toHaveCount(1);
    }
  }
});


test("Installation uses shared command controls and preserves the agent setup prompt", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
      writeText: async (text: string) => { document.documentElement.dataset.copiedCommand = text; },
    } });
  });
  await page.goto("/docs/installation");
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  await expect(page.getByRole("heading", { name: "Installation", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Copy npx dojofoo install", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-copied-command", "npx dojofoo install");
  await page.getByRole("button", { name: "Copy Prompt", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-copied-command", AGENT_PROMPT);
});

test("public theme preference keeps light, dark and system modes with native fades", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    const native = document.startViewTransition.bind(document);
    (window as any).__themeTransitions = [];
    document.startViewTransition = ((options: any) => {
      const transition = native(options);
      // What the fade shows once it starts: the page in its new mode
      transition.ready.then(() => (window as any).__themeTransitions.push(document.documentElement.classList.contains("dark") ? "dark" : "light")).catch(() => {});
      return transition;
    }) as typeof document.startViewTransition;
  });
  await page.goto("/docs");
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  const toggle = page.locator("footer").getByRole("button", { name: /^Theme:/ });
  await expect(toggle).toHaveAccessibleName(/^Theme: dark/);
  await toggle.click();
  await expect(toggle).toHaveAccessibleName(/^Theme: system/);
  await expect(page.locator("html")).toHaveClass(/light/);
  await expect.poll(() => page.evaluate(() => (window as any).__themeTransitions.length)).toBe(1);
  await toggle.click();
  await expect(toggle).toHaveAccessibleName(/^Theme: light/);
  await toggle.click();
  await expect(toggle).toHaveAccessibleName(/^Theme: dark/);
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect.poll(() => page.evaluate(() => (window as any).__themeTransitions)).toEqual(["light", "dark"]);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  await expect(toggle).toHaveAccessibleName(/^Theme: dark/);
});

test("mobile documentation keeps its page navigation and outline within reach", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/docs");
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  // The sections and pages fold into the header's menu, as in Fumadocs
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  await expect(menu).toBeInViewport();
  await menu.click();
  const navigation = page.getByRole("complementary", { name: "Menu", exact: true });
  await expect(navigation).toBeVisible();
  // Its close in the burger's place
  const burger = await menu.boundingBox();
  await expect.poll(() => navigation.getByRole("button", { name: "Close menu", exact: true }).boundingBox()).toEqual(burger);
  await page.keyboard.press("Escape");
  await expect(navigation).toBeHidden();
  await menu.click();
  // The sections in a dropdown; picking one leaves the menu open on its pages
  await navigation.getByRole("button", { name: "Section: Usage", exact: true }).click();
  await page.getByRole("menuitemradio", { name: "Authoring", exact: true }).click();
  await expect(page).toHaveURL(/\/authoring$/);
  await expect(navigation.getByRole("button", { name: "Section: Authoring", exact: true })).toBeVisible();
  await navigation.getByRole("button", { name: "Section: Authoring", exact: true }).click();
  await page.getByRole("menuitemradio", { name: "Usage", exact: true }).click();
  await navigation.getByRole("link", { name: "Quickstart", exact: true }).click();
  await expect(page).toHaveURL(/\/docs\/quickstart$/);
  await expect(navigation).toBeHidden();
  // What's on the page is a bar in the sticky header, opening into the outline
  const outline = page.getByRole("button", { name: /^On this page/ });
  await expect(outline).toBeInViewport();
  await outline.click();
  await expect(outline).toHaveAttribute("aria-expanded", "true");
  // The outline the bar controls
  const popup = page.locator(`#${await outline.getAttribute("aria-controls")}`);
  const first = popup.getByRole("link").first();
  const href = await first.getAttribute("href");
  const section = (await first.textContent())!;
  await first.click();
  await expect.poll(() => new URL(page.url()).hash).toBe(href);
  await expect(popup).toBeHidden();
  // Shut again, the bar names the part being read
  await expect(outline).toHaveAttribute("aria-expanded", "false");
  await expect(outline).toHaveAccessibleName(new RegExp(section.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  await expect(outline).toBeInViewport();
});
