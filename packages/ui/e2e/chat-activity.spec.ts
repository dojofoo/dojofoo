import { expect, test } from "@playwright/test";

test("the outer chain grows with expanded steps; only reasoning bodies scroll", async ({ page }) => {
  await page.goto("/iframe.html?id=chat-activity--expandable-chain&viewMode=story");
  await page.getByRole("button", { name: "Worked", exact: true }).click();
  const chain = page.getByRole("region", { name: "Activity details", exact: true });
  const before = await chain.boundingBox();
  await chain.getByRole("button", { name: "Reasoning", exact: true }).first().click();
  const body = page.getByRole("region", { name: "Reasoning step details" }).first();
  await expect(body).toBeVisible();
  expect(await body.evaluate(node => node.scrollHeight > node.clientHeight)).toBe(true);
  await expect.poll(async () => (await chain.boundingBox())!.height).toBeGreaterThan(before!.height + 150);
  await body.focus();
  await page.keyboard.press("PageDown");
  await expect.poll(() => body.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
  await expect(chain.getByRole("button", { name: /read_file/ })).toHaveAttribute("aria-expanded", "false");
});

test("the waiting row stays mounted and fixed when reasoning arrives", async ({ page }) => {
  await page.goto("/iframe.html?id=chat-streaming-cassettes--multiple-choice&viewMode=story");
  const row = page.getByRole("button", { name: "Thinking", exact: true });
  await expect(row).toBeVisible();
  await expect(row).toBeDisabled();
  const original = await row.elementHandle();
  // Just after it mounts the row is still settling (its top moves up to 12px): measure it once two reads agree
  let box = null as Awaited<ReturnType<typeof row.boundingBox>>;
  await expect.poll(async () => { const previous = box; box = await row.boundingBox(); return JSON.stringify(box) === JSON.stringify(previous); }).toBe(true);
  await expect(row).toBeDisabled();
  await expect(row).toBeEnabled();
  expect(await row.evaluate((node, first) => node === first, original)).toBe(true);
  expect(await row.boundingBox()).toEqual(box);
  const completed = page.getByRole("button", { name: /^(Thought|Worked)/ });
  await expect(completed).toBeVisible();
  expect(await completed.evaluate((node, first) => node === first, original)).toBe(true);
  const after = await completed.boundingBox();
  expect(after?.x).toBe(box?.x);
  expect(after?.y).toBe(box?.y);
  expect(after?.height).toBe(box?.height);
});

test("cassette drops obsolete selectors and does not restart waiting after reasoning", async ({ page }) => {
  await page.addInitScript(() => {
    const observed = { duplicate: false };
    Object.assign(window, { activityObservation: observed });
    new MutationObserver(() => {
      const reasoning = [...document.querySelectorAll("button")].some(button => /^(Thinking|Thought)(\s|$)/.test(button.textContent?.trim() ?? ""));
      if (reasoning && document.querySelector('[data-testid="waiting-for-output"]')) observed.duplicate = true;
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
  await page.goto("/iframe.html?id=chat-streaming-cassettes--thought-indicator&viewMode=story");
  await expect(page.getByText("What input would help verify tabs behave the same way?", { exact: false })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Active course", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("combobox")).toHaveCount(0);
  await expect(page.getByTestId("waiting-for-output")).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { activityObservation: { duplicate: boolean } }).activityObservation.duplicate)).toBe(false);
});
