import { expect, test } from "./fixtures";
import { AGENT_PROMPT } from "../src/components/install-prompt";

test("docs pages navigate in place, copy their Markdown, link their sections and keep browser history", async ({ page }) => {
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
  // The docs' sections, without the catalog
  await expect(page.getByRole("navigation", { name: "Documentation", exact: true }).getByRole("link", { name: "Dojos", exact: true })).toHaveCount(0);
  // Scrolled, the page list stays below the sticky header
  await page.evaluate(() => window.scrollTo(0, 200));
  await expect.poll(async () => {
    const [header, sidebar] = await Promise.all([page.getByRole("banner").boundingBox(), tree.boundingBox()]);
    return sidebar!.y >= header!.y + header!.height - 1;
  }).toBe(true);
  await page.evaluate(() => window.scrollTo(0, 0));
  // That the click stays on the same document: site-navigation.spec.ts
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
  await tree.getByRole("link", { name: "Standalone", exact: true }).click({ modifiers: ["ControlOrMeta"] });
  const tab = await opened;
  await expect(tab).toHaveURL(/\/docs\/installation$/);
  await expect(tab.getByRole("heading", { name: "Standalone", exact: true })).toBeVisible();
  await tab.close();
  expect(errors).toEqual([]);
});

test("documentation sections and course guides keep their real compiled pages", async ({ page }) => {
  for (const [path, title] of [["/authoring", "Authoring"], ["/developers", "Developers"], ["/docs/api", "API"], ["/docs/courses/effect-ts", "Effect-TS"]]) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("complementary", { name: "Pages", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: title, exact: true, level: 1 })).toBeVisible();
    if (path === "/docs/courses/effect-ts") {
      await expect(page.getByRole("complementary", { name: "Pages", exact: true }).getByRole("link", { name: "Overview", exact: true })).toHaveAttribute("href", "/docs/courses");
      await expect(page.getByRole("navigation", { name: "More pages", exact: true }).locator('a[href="/docs/courses/pydantic-agents"]')).toHaveCount(1);
    }
  }
  // Values from the pages' own content
  await page.goto("/docs/api");
  await expect(page.getByText("https://dojo.foo/api/v1", { exact: true })).toBeVisible();
  await page.goto("/docs/commands/ui");
  await expect(page.getByText("https://dojo.localhost", { exact: true })).toBeVisible();
});


test("Installation uses shared command controls and preserves the agent setup prompt", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
      writeText: async (text: string) => { document.documentElement.dataset.copiedCommand = text; },
    } });
  });
  await page.goto("/docs/quickstart");
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  const article = page.getByRole("article");
  for (const [runner, command] of [
    ["pnpm", "pnpm dlx dojofoo"], ["Bun", "bunx dojofoo"],
    ["Yarn", "yarn dlx -p npm npx dojofoo"], ["npx", "npx dojofoo"],
  ] as const) {
    await article.getByRole("tab", { name: runner, exact: true }).click();
    await article.getByRole("button", { name: "Copy " + command, exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-copied-command", command);
  }
  const pages = page.getByRole("complementary", { name: "Pages" });
  await expect(pages.getByText("Installation", { exact: true })).toBeVisible();
  await pages.getByRole("link", { name: "Pi Roam", exact: true }).click();
  await expect(article).toContainText("pi-roam plugin install npm:@dojofoo/roam-plugin");
  await pages.getByRole("link", { name: "Standalone", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  await expect(page.getByRole("heading", { name: "Standalone", exact: true })).toBeVisible();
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
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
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
  await expect(page.getByRole("heading", { name: "Quickstart", exact: true })).toBeInViewport();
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
