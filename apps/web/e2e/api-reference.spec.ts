import { expect, test } from "./fixtures";

// The spec these pages are generated from, as the API serves it through the website: api-proxy.spec.ts
test("API docs list endpoints by collection, show highlighted examples without an editor and keep them on phones", async ({ page }) => {
  const errors: string[] = [];
  const editors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => { if (/monaco|editor-worker|editor-core/i.test(request.url())) editors.push(request.url()); });
  await page.goto("/docs/api/list-courses");
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  await expect(page.getByRole("heading", { name: "List courses", exact: true })).toBeVisible();
  // The sidebar: each endpoint as its method and path
  await expect(page.getByRole("link", { name: "GET /health, Check health", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "POST /events, Record a lifecycle event", exact: true })).toBeVisible();
  const api = page.getByRole("article");
  // No playground and no response schema: the method and path, the parameters, and the examples on the right
  await expect(api.getByRole("button", { name: "Send", exact: true })).toHaveCount(0);
  await expect(api.getByRole("heading", { name: /^Response Body/ })).toHaveCount(0);
  const examples = api.getByRole("complementary", { name: "Request and response examples" });
  await expect(examples.getByRole("tab", { name: "cURL", exact: true })).toBeVisible();
  await expect(examples.getByRole("tab", { name: "JavaScript", exact: true })).toHaveCount(0);
  await expect(examples.getByRole("tab", { name: "200", exact: true })).toBeVisible();
  await expect(examples.getByRole("button", { name: "Copy code" }).first()).toBeVisible();
  // Highlighted: the request's code shows in more than one color
  const code = examples.locator("pre").first();
  await expect(code).toContainText("curl -X GET");
  expect(await code.evaluate(pre => new Set([...pre.querySelectorAll("*")]
    .filter(element => element.childElementCount === 0 && element.textContent!.trim())
    .map(element => getComputedStyle(element).color)).size)).toBeGreaterThan(1);
  await page.goto("/docs/api/list-course-profiles");
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  await expect(page.getByRole("heading", { name: "List course profiles", exact: true })).toBeVisible();
  const request = page.locator("[data-api-request]");
  await expect(request).toContainText("/api/v1/course-profiles");
  await expect.poll(async () => {
    const title = await page.getByRole("heading", { name: "List course profiles", exact: true }).boundingBox();
    const box = await request.boundingBox();
    return title && box ? box.y - (title.y + title.height) : -1;
  }).toBeGreaterThanOrEqual(20);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(api.locator("pre").first()).toBeVisible();
  // The article takes the width; the endpoints fold into the header's menu
  await expect.poll(async () => (await api.boundingBox())!.width).toBeGreaterThanOrEqual(340);
  await expect(page.getByRole("complementary", { name: "Pages", exact: true })).toBeHidden();
  const menu = page.getByRole("complementary", { name: "Menu", exact: true });
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(menu.getByRole("link", { name: "GET /health, Check health", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
  expect(editors).toEqual([]);
});
