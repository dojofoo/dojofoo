import { expect, test, type Locator, type Page } from "@playwright/test";

/** The width of a line of code: monospaced, it scales with the font size */
const lineWidth = (line: Locator) => line.evaluate(element => element.firstElementChild!.getBoundingClientRect().width);

async function choose(page: Page, label: string, option: string) {
  await page.getByRole("button", { name: new RegExp(`^${label}:`) }).click();
  await page.getByRole("menuitemradio", { name: option, exact: true }).click();
}

test("content settings replace the brief and apply code preferences without losing edits", async ({ page }) => {
  await page.goto("/iframe.html?id=pages-dojo--learner-kata&viewMode=story");
  const code = page.getByRole("textbox", { name: "Code editor", exact: true });
  // A short line of the kata, which stays on one line when wrapping is on
  await expect(page.locator(".view-lines .view-line").filter({ hasText: /\S{3}/ }).first()).toBeVisible();
  const texts = await page.locator(".view-lines .view-line").allTextContents();
  const short = texts.map(text => text.replace(/\u00a0/g, " ").trim()).filter(text => text.length >= 3).sort((a, b) => a.length - b.length)[0];
  const line = page.locator(".view-lines .view-line").filter({ hasText: short }).first();
  await code.focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("\n// settings keep this draft " + "wrapped ".repeat(50));
  await page.getByRole("button", { name: "Show settings", exact: true }).click();
  const settings = page.getByRole("complementary", { name: "Settings", exact: true });
  await expect(settings.getByRole("tab", { name: "Code", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(settings.getByRole("tab", { name: "Material", exact: true })).toBeVisible();
  await expect(settings.getByRole("tab", { name: "Sensei", exact: true })).toHaveCount(0);
  await settings.getByRole("switch", { name: "Line numbers", exact: true }).click();
  await expect(page.locator(".monaco-editor .line-numbers")).toHaveCount(0);
  const defaultWidth = await lineWidth(line);
  await expect(settings.getByRole("button", { name: /^Code font size: 16\.5 px/ })).toBeVisible();
  await choose(page, "Code font size", "14 px");
  await expect.poll(async () => (await lineWidth(line)) / defaultWidth).toBeCloseTo(14 / 16.5, 2);
  const unwrapped = await page.locator(".view-lines .view-line").count();
  await settings.getByRole("switch", { name: "Line wrapping", exact: true }).click();
  await expect.poll(() => page.locator(".view-lines .view-line").count()).toBeGreaterThan(unwrapped);
  await expect(settings.getByRole("switch", { name: "Line wrapping", exact: true })).toBeChecked();
  await expect(page.locator(".view-lines")).toContainText("// settings keep this draft");
  await page.reload();
  await page.getByRole("button", { name: "Show settings", exact: true }).click();
  await expect(settings.getByRole("switch", { name: "Line wrapping", exact: true })).toBeChecked();
  await expect(settings.getByRole("switch", { name: "Line numbers", exact: true })).not.toBeChecked();
  await settings.getByRole("button", { name: "Reset Code defaults", exact: true }).click();
  await expect(settings.getByRole("switch", { name: "Line numbers", exact: true })).toBeChecked();
  await expect.poll(() => lineWidth(line)).toBeCloseTo(defaultWidth, 0);
});

// What a person sees in the settings for saved preferences, tab by tab: menus by their value, switches on or off
const defaults = {
  Material: { "Text size": "Default", "Reading width": "Comfortable", Resources: "Inline", "Resource previews": true },
  Code: { "Line wrapping": false, "Line numbers": true },
};
for (const [damage, saved, shown] of [
  ["invalid fields", JSON.stringify({
    material: { textSize: -100, width: "wide", resources: "overlay", previews: false },
    code: { wrap: true, lineNumbers: "no" },
    unknown: { surprise: true },
  }), {
    Material: { ...defaults.Material, "Reading width": "Wide", "Resource previews": false },
    Code: { ...defaults.Code, "Line wrapping": true },
  }],
  ["malformed sections", JSON.stringify({ material: null, code: [] }), defaults],
  ["unreadable data", "broken", defaults],
] as const) test(`saved settings with ${damage} fall back field by field, keeping the valid ones`, async ({ page }) => {
  await page.addInitScript(value => localStorage.setItem("uix:content-preferences", value), saved);
  await page.goto("/iframe.html?id=components-organisms-content-settings--playground&viewMode=story");
  const settings = page.getByRole("complementary", { name: "Settings", exact: true });
  for (const [tab, fields] of Object.entries(shown)) {
    await settings.getByRole("tab", { name: tab, exact: true }).click();
    for (const [label, value] of Object.entries(fields)) {
      if (typeof value === "string") await expect(settings.getByRole("button", { name: `${label}: ${value}`, exact: true })).toBeVisible();
      else if (value) await expect(settings.getByRole("switch", { name: label, exact: true })).toBeChecked();
      else await expect(settings.getByRole("switch", { name: label, exact: true })).not.toBeChecked();
    }
  }
});

test("material settings change reading and resource presentation", async ({ page }) => {
  await page.goto("/iframe.html?id=components-organisms-content-settings--material&viewMode=story");
  const settings = page.getByRole("complementary", { name: "Settings", exact: true });
  await settings.getByRole("tab", { name: "Material", exact: true }).click();
  const paragraph = page.getByText("Keep the positive readings without changing the original list.", { exact: false });
  // The width of the paragraph's first word, which follows its font size
  const wordWidth = () => paragraph.evaluate(element => {
    const range = document.createRange();
    range.setStart(element.firstChild!, 0);
    range.setEnd(element.firstChild!, "Keep".length);
    return range.getBoundingClientRect().width;
  });
  const regular = await wordWidth();
  await choose(page, "Text size", "Large");
  await expect.poll(async () => (await wordWidth()) / regular).toBeCloseTo(17 / 15, 1);
  const comfortable = (await paragraph.boundingBox())!.width;
  await choose(page, "Reading width", "Wide");
  await expect.poll(async () => (await paragraph.boundingBox())!.width).toBeGreaterThan(comfortable);
  await choose(page, "Resources", "Side panel");
  const resources = page.getByRole("group", { name: "Resources", exact: true });
  await expect.poll(async () => (await resources.boundingBox())!.x - ((await paragraph.boundingBox())!.x + (await paragraph.boundingBox())!.width)).toBeGreaterThanOrEqual(0);
  await settings.getByRole("switch", { name: "Resource previews", exact: true }).click();
  await expect(page.getByRole("link", { name: /TypeScript Handbook/ })).toBeHidden();
  await page.getByText("Resources (1)", { exact: true }).click();
  await expect(page.getByRole("link", { name: /TypeScript Handbook/ })).toBeVisible();
});

test("video defaults update the media element and resume a saved position", async ({ page }) => {
  await page.goto("/iframe.html?id=pages-dojo--learner-intro&viewMode=story");
  const video = page.locator("video");
  await expect(page.getByRole("button", { name: "Show settings", exact: true })).toBeVisible();
  // The lesson's clip is shorter than the positions used here; give it a ten-second duration
  const loadTenSeconds = () => video.evaluate((element: HTMLVideoElement) => {
    Object.defineProperty(element, "duration", { configurable: true, value: 10 });
    element.dispatchEvent(new Event("loadedmetadata"));
  });
  const playTo = (time: number) => video.evaluate((element: HTMLVideoElement, value) => { element.currentTime = value; element.dispatchEvent(new Event("timeupdate")); }, time);
  const position = () => video.evaluate((element: HTMLVideoElement) => element.currentTime);
  await loadTenSeconds();
  await playTo(6);
  await page.reload();
  await expect(page.getByRole("button", { name: "Show settings", exact: true })).toBeVisible();
  await loadTenSeconds();
  await expect.poll(position).toBe(6);
  await page.getByRole("button", { name: "Show settings", exact: true }).click();
  const settings = page.getByRole("complementary", { name: "Settings", exact: true });
  await expect(settings.getByRole("tab", { name: "Video", exact: true })).toHaveAttribute("aria-selected", "true");
  await choose(page, "Playback speed", "1.5×");
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.playbackRate)).toBe(1.5);
  await expect(settings.getByRole("switch", { name: "Autoplay next video", exact: true })).not.toBeChecked();
  await video.evaluate((element: HTMLVideoElement) => { element.addTextTrack("captions", "English", "en"); });
  await settings.getByRole("switch", { name: "Resume playback", exact: true }).click();
  await playTo(7);
  await settings.getByRole("switch", { name: "Resume playback", exact: true }).click();
  await expect.poll(position).toBe(7);
  await settings.getByRole("switch", { name: "Captions", exact: true }).click();
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.textTracks[0].mode)).toBe("showing");
  await settings.getByRole("switch", { name: "Autoplay next video", exact: true }).click();
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.autoplay)).toBe(true);
});

test("slide settings control the built deck and show its real thumbnails", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/iframe.html?id=pages-dojo--learner-slides&viewMode=story");
  await page.getByRole("button", { name: "Show settings", exact: true }).click();
  const settings = page.getByRole("complementary", { name: "Settings", exact: true });
  await expect(settings.getByRole("tab", { name: "Slides", exact: true })).toHaveAttribute("aria-selected", "true");
  const deck = page.frameLocator('iframe[title="Objects · Slidev"]');
  const navigation = page.getByRole("navigation", { name: "Slide navigation", exact: true });
  await expect(navigation.getByLabel("Slide progress", { exact: true })).toHaveText(/1 \/ 3/);
  await settings.getByRole("switch", { name: "Slide thumbnails", exact: true }).click();
  await expect(deck.getByRole("navigation", { name: "Slide thumbnails", exact: true })).toBeVisible();
  await deck.getByRole("button", { name: "Go to slide 2", exact: true }).click();
  await expect(navigation.getByLabel("Slide progress", { exact: true })).toHaveText(/2 \/ 3/);
  await settings.getByRole("switch", { name: "Slide progress", exact: true }).click();
  await expect(navigation.getByLabel("Slide progress", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("progressbar", { name: "Slide completion", exact: true })).toHaveCount(0);
  await choose(page, "Slide fit", "Fit to width");
  await expect(settings.getByRole("button", { name: /^Slide fit: Fit to width/ })).toBeVisible();
  await settings.getByRole("switch", { name: "Reduced slide motion", exact: true }).click();
  await expect(deck.locator("html")).toHaveAttribute("data-dojo-reduced-motion");
});

test("inline lesson video uses shared controls without projecting light onto scrolled material", async ({ page }) => {
  await page.goto("/iframe.html?id=components-organisms-video-stage--inline&viewMode=story");
  const stage = page.locator(".ui-vs");
  const video = stage.locator("video");
  await expect(stage).toBeVisible();
  await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.readyState)).toBeGreaterThanOrEqual(1);
  await stage.hover();
  const controls = stage.getByRole("group", { name: "Player controls", exact: true });
  await controls.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.currentTime)).toBeGreaterThan(0);
  await controls.getByRole("button", { name: "Pause", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  const bounds = await stage.boundingBox();
  expect(bounds!.width / bounds!.height).toBeCloseTo(16 / 9, 1);
});
