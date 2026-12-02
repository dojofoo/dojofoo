import { expect, test } from "@playwright/test";

test("account settings keep their frames, list spacing and onboarding corner shapes", async ({ page }) => {
  await page.goto("/settings/theme");
  const settings = page.getByRole("region", { name: "Account settings" });
  await expect(settings).toBeVisible();
  const options = settings.getByRole("radiogroup", { name: "Theme", exact: true }).getByRole("radio");
  await expect(options.first()).toBeVisible();
  await expect.poll(async () => (await options.nth(1).boundingBox())!.y - ((await options.first().boundingBox())!.y + (await options.first().boundingBox())!.height)).toBeGreaterThanOrEqual(4);
  const code = settings.locator(".ui-setup__code");
  expect(await code.evaluate(element => {
    const css = getComputedStyle(element);
    return [css.borderTopWidth, css.borderRightWidth, css.borderBottomWidth, css.borderLeftWidth].every(width => parseFloat(width) >= 1);
  })).toBe(true);
  await settings.getByRole("tab", { name: "Profile", exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/profile$/);
  expect(await settings.locator(".ui-sb-form").evaluate(element => {
    const reference = document.createElement("div");
    reference.className = "ui-ob-card";
    document.body.append(reference);
    const matches = getComputedStyle(element).borderRadius === getComputedStyle(reference).borderRadius
      && getComputedStyle(element).getPropertyValue("corner-shape") === getComputedStyle(reference).getPropertyValue("corner-shape");
    reference.remove();
    return matches;
  })).toBe(true);
});

test("switching profile and theme preserves the selector without a page transition", async ({ page }) => {
  await page.goto("/settings/theme");
  const settings = page.getByRole("region", { name: "Account settings" });
  await expect(settings.getByRole("tab", { name: "Theme", exact: true })).toHaveAttribute("aria-selected", "true");
  await page.evaluate(() => {
    Reflect.set(window, "settingsTransitionCount", 0);
    Reflect.set(window, "settingsTabs", document.querySelector('.ui-sb [role="tablist"]'));
    const original = document.startViewTransition.bind(document);
    document.startViewTransition = ((...args: Parameters<typeof original>) => {
      Reflect.set(window, "settingsTransitionCount", Reflect.get(window, "settingsTransitionCount") + 1);
      return original(...args);
    }) as typeof document.startViewTransition;
  });
  await settings.getByRole("tab", { name: "Profile", exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/profile$/);
  await settings.getByRole("tab", { name: "Theme", exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/theme$/);
  expect(await page.evaluate(() => Reflect.get(window, "settingsTransitionCount"))).toBe(0);
  expect(await page.evaluate(() => Reflect.get(window, "settingsTabs") === document.querySelector('.ui-sb [role="tablist"]'))).toBe(true);
});
