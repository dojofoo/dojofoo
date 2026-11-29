import { expect, test } from "@playwright/test";
import { painted } from "./probes";

for (const theme of ["dark", "light"]) test(`controlled conversation preserves result content and disclosure in ${theme}`, async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(`/iframe.html?id=components-organisms-conversation--controlled&viewMode=story&globals=theme:${theme}`);
  const conversation = page.getByRole("region", { name: "Conversation", exact: true });
  const panel = page.getByRole("button", { name: "Checking solution", exact: true });
  // While the panel is shut its content is hidden from assistive technology too
  const call = page.getByRole("button", { name: /^lesson\.check/, includeHidden: true });
  await expect(panel).toHaveAttribute("aria-expanded", "false");
  await expect.poll(() => painted(call)).toBe(false);
  await panel.click();
  await expect(panel).toHaveAttribute("aria-expanded", "true");
  await expect.poll(() => painted(call)).toBe(true);
  await call.click();
  await expect(page.getByRole("status")).toHaveText("lesson.check running");
  await page.getByRole("button", { name: "Finish check", exact: true }).click();
  await expect(page.getByRole("region", { name: "Structured result" })).toContainText("2 tests passed");
  await expect(conversation).not.toContainText("Raw fallback");
  await expect(call).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("button", { name: "Fail check", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("lesson.check failed: The runner could not start.");
  await expect(page.getByText("The runner could not start.", { exact: true })).toBeVisible();
  // The learner's message sits on the right, the assistant's reply on the left
  const asked = (await page.getByText("Can you check my solution?", { exact: true }).boundingBox())!;
  const reply = (await page.getByText("The check output stays with the tool call.", { exact: true }).boundingBox())!;
  expect(asked.x).toBeGreaterThan(reply.x + reply.width / 2);
  await page.getByRole("button", { name: "Checked solution", exact: true }).click();
  await expect.poll(() => painted(call)).toBe(false);
  await page.screenshot({ path: info.outputPath(`conversation-${theme}.png`) });
  expect(errors).toEqual([]);
});
