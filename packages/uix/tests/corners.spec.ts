import { expect, test } from "@playwright/test";
import { cornerInset } from "./probes";

for (const theme of ["dark", "light"]) {
  test(`tool call running and failure controls keep rounded corners in ${theme}`, async ({ page }) => {
    for (const status of ["running", "error"]) {
      await page.goto(`/iframe.html?id=components-organisms-tool-call-card--default&viewMode=story&globals=theme:${theme}&args=status:${status}`);
      const head = page.getByRole("button", { name: /^read_file/ });
      await head.click();
      await expect(head).toHaveAttribute("aria-expanded", "true");
      const target = status === "error" ? page.getByRole("button", { name: "Retry", exact: true }) : head;
      await target.hover();
      expect(await cornerInset(target, "top-left")).toBeGreaterThan(0);
      expect(await cornerInset(target, "top-right")).toBeGreaterThan(0);
    }
  });

  test(`tool call hover, focus and expanded edges stay rounded in ${theme}`, async ({ page }) => {
    await page.goto(`/iframe.html?id=components-organisms-tool-call-card--default&viewMode=story&globals=theme:${theme}`);
    const head = page.getByRole("button", { name: /^read_file/ });
    await expect(head).toBeVisible();
    await head.hover();
    // Closed, the hovered header is a rounded box; open, its bottom edge meets the body square
    const check = async (open: boolean) => {
      await expect.poll(() => cornerInset(head, "top-left")).toBeGreaterThan(0);
      const top = await cornerInset(head, "top-left");
      expect(await cornerInset(head, "top-right")).toBe(top);
      if (open) expect(await cornerInset(head, "bottom-left")).toBe(0);
      else expect(await cornerInset(head, "bottom-left")).toBe(top);
    };
    await check(false);
    await head.focus();
    await page.keyboard.press("Enter");
    await expect(head).toHaveAttribute("aria-expanded", "true");
    // The focus ring draws its own outline around the header; read the header's corners without it
    await head.blur();
    await head.hover();
    await check(true);
    const copy = page.getByRole("button", { name: "Copy result", exact: true });
    await copy.hover();
    expect(await cornerInset(copy)).toBeGreaterThan(0);
    await head.click();
    await expect(head).toHaveAttribute("aria-expanded", "false");
    await head.hover();
    await check(false);
  });

  test(`featured course corners stay rounded across every layer in ${theme}`, async ({ page }) => {
    await page.goto(`/iframe.html?id=pages-dojo--explore&viewMode=story&globals=theme:${theme}`);
    await expect(page.getByRole("list", { name: "Featuring" })).toBeVisible({ timeout: 15_000 });
    // The card's front face covers it; no layer inside pokes into its rounded corners
    const card = page.getByRole("list", { name: "Featuring" }).getByRole("listitem").first().getByRole("button", { name: /show details/ });
    for (const corner of ["top-left", "top-right", "bottom-left", "bottom-right"] as const) expect(await cornerInset(card, corner), corner).toBeGreaterThan(0);
  });
}

test("button corners are rounded", async ({ page }) => {
  await page.goto("/iframe.html?id=components-atoms-button--default&viewMode=story");
  const button = page.getByRole("button", { name: "Continue", exact: true });
  await expect(button).toBeVisible();
  for (const corner of ["top-left", "bottom-right"] as const) expect(await cornerInset(button, corner), corner).toBeGreaterThan(0);
});
