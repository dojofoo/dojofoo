import { expect, test } from "@playwright/test";
import { cornerInset } from "./probes";

test("switch states stay round and work with keyboard in both modes", async ({ page }) => {
  for (const theme of ["light", "dark"]) {
    await page.goto(`/iframe.html?id=components-atoms-switch--states&viewMode=story&globals=theme:${theme}`);
    const switches = page.getByRole("switch");
    await expect(switches).toHaveCount(8);
    // A switched-on track is a pill: its ends are half circles, rounder than a squircle of the same size would be
    for (const on of await page.getByRole("switch", { checked: true }).all()) {
      const box = (await on.boundingBox())!;
      expect(await cornerInset(on, "top-left"), theme).toBeGreaterThanOrEqual(box.height * 0.12);
      expect(await cornerInset(on, "bottom-right"), theme).toBeGreaterThanOrEqual(box.height * 0.12);
    }
  }
  const toggle = page.getByRole("switch", { name: "light off", exact: true });
  await toggle.focus();
  await toggle.press("Space");
  await expect(toggle).toBeChecked();
  await toggle.press("Enter");
  await expect(toggle).not.toBeChecked();
  await expect(page.getByRole("switch", { name: "dark disabled on", exact: true })).toBeDisabled();
  await expect(page.getByRole("switch", { name: "dark disabled on", exact: true })).toBeChecked();
});

test("theme sandbox uses the shared switch in both modes", async ({ page }) => {
  await page.goto("/iframe.html?id=components-atoms-switch--states&viewMode=story");
  const shared = (await page.getByRole("switch").first().boundingBox())!;
  await page.goto("/iframe.html?id=templates-theme-sandbox--sandbox&viewMode=story");
  const toggles = page.getByRole("switch", { name: "Switch", exact: true });
  await expect(toggles).toHaveCount(2);
  for (const toggle of await toggles.all()) {
    const box = (await toggle.boundingBox())!;
    expect([box.width, box.height]).toEqual([shared.width, shared.height]);
    await toggle.click();
    await expect(toggle).not.toBeChecked();
  }
});
