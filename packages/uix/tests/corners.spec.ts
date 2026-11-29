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

  test(`every active story renders without an error in ${theme}`, async ({ page, request }) => {
    const { entries } = await (await request.get("/index.json")).json();
    const ids = Object.keys(entries).filter(id => /^(pages|components|templates)-/.test(id) && entries[id].type === "story");
    // The full catalog takes about one second per story, plus initial loading.
    test.setTimeout(ids.length * 2_000 + 30_000);
    for (const id of ids) {
      await test.step(id, async () => {
        await page.goto(`/iframe.html?id=${id}&viewMode=story&globals=theme:${theme}`);
        const surface = page.locator("#storybook-root > *").first();
        if (id === "components-molecules-message-queue--empty") await expect(surface).toBeEmpty();
        else await expect(surface).toBeVisible();
        await expect(page.locator(".sb-errordisplay")).not.toBeVisible();
      });
    }
  });
}
