import { expect, test } from "@playwright/test";

test("a wide slide deck collapses its cramped description and can share the height equally", async ({ page }, info) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  const snapshot = {
    dojo: "slides", title: "Slide course", lessonTitle: "Introduction", lessonId: "intro", lessonIndex: 0,
    completedLessons: 0, lessons: [{ id: "intro", title: "Introduction", state: "active" }],
    slides: [{ id: "first", title: "First slide", locked: false }], references: [], unlockedStep: 0, step: 0,
    totalSteps: 1, current: { id: "first", type: "present", title: "First slide", content: "Slide content", contentBase: null },
    response: null, complete: false, deck: "slides.html",
    course: { description: "Course description", intro: { content: "# Description\n\n" + "Useful course detail.\n\n".repeat(30) } },
  };
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path.startsWith("/api/control/learning-sessions/")) return route.fulfill({ json: { id: "slides", title: "Slide course", workspaceId: "workspace", mode: "interactive", kata: null } });
    if (path === "/api/interactive/asset") return route.fulfill({ contentType: "text/html", body: '<!doctype html><html style="height:100%;background:#213b45;color:white"><body style="display:grid;place-items:center;height:90%;font:32px sans-serif">Slide content</body></html>' });
    if (path.endsWith("/interactive")) return route.fulfill({ json: snapshot });
    if (path === "/api/teaching/preview") return route.fulfill({ json: { blocks: [{ type: "html", html: "<p>Useful course detail.</p>".repeat(30) }] } });
    return route.fulfill({ status: 404 });
  });
  await page.goto("/learn/slides");
  const deck = page.getByTestId("interactive-material");
  await expect(deck).toBeVisible();
  await page.getByRole("button", { name: "Hide chat", exact: true }).click();
  const show = page.getByRole("button", { name: "Show description", exact: true });
  await expect(show).toBeVisible();
  await expect(page.locator(".ui-as-chat__details")).toBeHidden();
  await show.click();
  const hide = page.getByRole("button", { name: "Hide description", exact: true });
  await expect(hide).toBeVisible();
  const stage = page.locator(".ui-as-chat__code");
  const details = page.locator(".ui-as-chat__details");
  await expect(details).toBeVisible();
  await expect.poll(async () => Math.abs((await stage.boundingBox())!.height - (await details.boundingBox())!.height)).toBeLessThan(2);
  expect((await details.boundingBox())!.height).toBeGreaterThan(250);
  await page.screenshot({ path: info.outputPath("description-expanded.png"), animations: "disabled" });
  await details.evaluate(element => { element.scrollTop = element.scrollHeight; });
  expect(await details.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  await hide.click();
  await expect(details).toBeHidden();
  await expect(show).toBeVisible();
  await expect.poll(async () => (await stage.boundingBox())!.height).toBeGreaterThan(700);
});
