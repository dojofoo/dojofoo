import { expect, test } from "./agent-chat.fixture";

test("New course retries failed creation and reopens the accepted native session from the dashboard", async ({ page, mountAgentChat }) => {
  const pending = Promise.withResolvers<void>();
  const names: string[] = [];
  let created = false;
  const draft = { workspaceId: "created-draft", name: "New course", description: "", mode: "katas", lastSeenAt: 1, sessionId: null };
  await page.routeWebSocket("**/api/authoring/changes*", () => {});
  await page.route("**/api/**", async route => {
    if (new URL(route.request().url()).pathname === "/api/local/setup") return route.fallback();
    const url = new URL(route.request().url());
    if (url.pathname === "/api/control/courses") return route.fulfill({ json: [] });
    if (url.pathname === "/api/control/authoring" && route.request().method() === "POST") {
      names.push(route.request().postDataJSON().name);
      if (names.length === 1) { await pending.promise; return route.fulfill({ status: 500, json: { error: "Draft disk is full" } }); }
      created = true;
      return route.fulfill({ status: 201, json: draft });
    }
    if (url.pathname === "/api/control/authoring") return route.fulfill({ json: created ? [draft] : [] });
    if (url.pathname.startsWith("/api/authoring/")) expect(url.searchParams.get("workspace")).toBe("created-draft");
    if (url.pathname.endsWith("/backend")) return route.fulfill({ json: { backend: "eve" } });
    if (url.pathname.endsWith("/draft")) return route.fulfill({ json: { root: "/draft", style: "katas", name: "New course", description: "", language: "", manifestSource: "name: New course\n", courseGuidance: "", rootFiles: [{ path: "dojo.yaml", label: "dojo.yaml", content: "name: New course\n" }], lessons: [], issues: [], courseChecks: [] } });
    return route.fulfill({ status: 404 });
  });
  const agent = await mountAgentChat(page, { workspaceId: "created-draft", files: false, existingSession: false });
  await page.goto("/");
  const button = page.getByRole("button", { name: /^New course/ });
  await expect(button).toBeVisible();
  await button.click();
  await expect(page.getByRole("button", { name: /^Creating course/ })).toBeDisabled();
  pending.resolve();
  await expect(page.getByRole("alert")).toContainText("Draft disk is full");
  await expect(button).toBeEnabled();
  await button.click();
  await expect.poll(() => agent.runtime.records.length).toBe(1);
  await expect(page).toHaveURL(/\/authoring\/created-draft$/u);
  await expect(page.getByRole("tab", { name: "dojo.yaml", exact: true })).toBeVisible();
  await expect(page.getByTestId("authoring-chat-composer").getByRole("textbox")).toBeEnabled();
  await expect(page).toHaveURL(/\/authoring\/created-draft$/u);
  expect(agent.runtime.records).toHaveLength(1);
  await page.getByRole("link", { name: "Dojo dashboard", exact: true }).click();
  const entry = page.getByRole("region", { name: "Authoring", exact: true }).getByRole("link", { name: /New course/i });
  await expect(entry).toHaveAttribute("href", "/authoring/created-draft");
  await entry.click();
  await expect(page.getByTestId("authoring-chat-composer").getByRole("textbox")).toBeEnabled();
  // The same conversation opens again: still one record
  expect(agent.runtime.records).toHaveLength(1);
  expect(names).toEqual(["New course", "New course"]);
});

test("the learner sidebar uses the Pages course card and Dashboard breadcrumb", async ({ page }) => {
  const writes: string[] = [];
  await page.route("**/api/workspaces/pages-course/**", route => {
    if (route.request().method() !== "GET") writes.push(route.request().url());
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/interactive")) return route.fulfill({ json: {
      dojo: "learner", title: "Learner course", lessonTitle: "First lesson", step: 0, totalSteps: 1, complete: false, response: null,
      lessonId: "first", lessonIndex: 0, completedLessons: 0, lessons: [{ id: "first", title: "First lesson", state: "active" }], slides: [], unlockedStep: 0, references: [],
      course: { name: "Learner course", version: "1.2.3", description: "A course about learning", author: "Course author", language: "TypeScript", lessons: 1 },
      current: { id: "first", type: "present", title: "First step", content: "Read and think.", contentBase: null },
    } });
    return route.fulfill({ status: 404 });
  });
  const course = { id: "learner", title: "Learner course", workspaceId: "pages-course", runId: "learner-run", mode: "interactive", kata: null,
    description: "A course about learning", version: "1.2.3", author: "Course author", language: "TypeScript", tags: [], lessons: ["first"] };
  await page.route(/\/api\/control\/(?:courses\/learner|learning-sessions\/learner-run)$/, route => route.fulfill({ json: course }));
  await page.goto("/interactive?workspace=pages-course&course=learner");
  const navigation = page.getByRole("navigation", { name: "Main menu", exact: true });
  await expect(page.getByRole("heading", { name: "First step", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Anonymous", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Anonymous", exact: true })).toBeInViewport({ ratio: 1 });
  await expect(navigation.getByRole("link", { name: "Courses", exact: true })).toHaveCount(0);
  await expect(navigation.getByRole("button", { name: "Courses", exact: true })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Breadcrumb", exact: true }).getByText("Dashboard", { exact: true })).toBeVisible();
  const card = page.locator(".lj-course .ui-course");
  await expect(card).toContainText("1.2.3");
  await expect(card).toContainText("Course author");
  await card.getByRole("button", { name: /show details$/ }).click();
  await expect(card.getByText("Language", { exact: true })).toBeVisible();
  await expect(card.getByText("TypeScript", { exact: true })).toBeVisible();
  await expect(card.getByText("Version", { exact: true })).toBeVisible();
  await card.getByRole("button", { name: /show the front$/ }).click();
  await expect(card.getByText("1.2.3", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Anonymous", exact: true })).toBeInViewport({ ratio: 1 });
  expect(writes).toEqual([]);
  await page.screenshot({ path: test.info().outputPath("learner-course-card.png"), animations: "disabled" });
});

test("the route error keeps its full trace and uses UIX recovery controls on a phone", async ({ page }) => {
  let broken = true;
  await page.route("**/api/control/courses", route => route.fulfill({ json: broken ? {} : [] }));
  await page.route("**/api/control/authoring", route => route.fulfill({ json: [] }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Something went wrong", exact: true })).toBeVisible();
  await expect(page.locator("pre")).toContainText("TypeError:");
  expect((await page.locator("pre").innerText()).split("\n").length).toBeGreaterThan(1);
  await expect(page.getByRole("button", { name: "Try again", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath("local-error-phone.png"), animations: "disabled" });
  broken = false;
  await page.getByRole("link", { name: "Back to courses", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your courses", exact: true })).toBeVisible();
});


test("Explore installs a starter and retries after a failed installation", async ({ page }) => {
  test.setTimeout(30_000);
  const writes: unknown[] = [];
  // Any other request that could change the learner's files (the course's conversation opens through the agent API)
  const otherWrites: string[] = [];
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (request.method() !== "GET" && path.startsWith("/api/") && !path.startsWith("/api/v1/") && !path.endsWith("/install") && path !== "/api/teaching/preview") otherWrites.push(path);
  });
  let installed = false;
  const course = { id: "create-your-own-dojo", title: "Create your own dojo", workspaceId: "beta", runId: "beta-run", mode: "interactive", kata: null,
    description: "", version: "0.0.3", language: "Other", tags: [], lessons: ["first"] };
  await page.route("**/api/workspaces/beta/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/conversation")) return route.fulfill({ json: { sessionId: null, messages: [], model: null } });
    if (path.endsWith("/interactive")) return route.fulfill({ json: {
      dojo: "create-your-own-dojo", title: "Create your own dojo", lessonTitle: "First lesson", step: 0, totalSteps: 1, complete: false, response: null,
      lessonId: "first", lessonIndex: 0, completedLessons: 0, lessons: [{ id: "first", title: "First lesson", state: "active" }], slides: [], unlockedStep: 0, references: [],
      current: { id: "first", type: "present", title: "Choose an audience", content: "Choose who you want to teach.", contentBase: null },
    } });
    return route.fulfill({ status: 404 });
  });
  await page.route("**/api/control/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/control/courses") return route.fulfill({ json: installed ? [{ dojo: course.id, runId: course.runId }] : [] });
    if (path === `/api/control/courses/${course.id}` || path === `/api/control/learning-sessions/${course.runId}`) {
      return installed ? route.fulfill({ json: course }) : route.fulfill({ status: 404, json: { error: "Course not installed" } });
    }
    if (path.endsWith("/install")) {
      writes.push(route.request().postDataJSON());
      if (writes.length === 1) return route.fulfill({ status: 500, json: { error: "Installation unavailable; your files are unchanged." } });
      installed = true;
      return route.fulfill({ status: 201, json: { workspaceId: "beta", courseId: course.id } });
    }
    return route.fulfill({ json: [] });
  });
  // The empty dashboard's Explore courses opens Explore; Details opens the course's own page, which survives a reload
  await page.goto("/");
  await page.getByRole("region", { name: "Studying", exact: true }).getByRole("button", { name: "Explore courses", exact: true }).click();
  await expect(page).toHaveURL(/\/explore$/u);
  await page.getByRole("button", { name: "Details Create your own dojo", exact: true }).click();
  await expect(page).toHaveURL(/\/course\/create-your-own-dojo$/u);
  await page.reload();
  const install = page.getByRole("button", { name: "Install course", exact: true });
  await expect(install).toBeEnabled();
  expect(writes).toEqual([]);
  await install.click();
  await expect(page.getByRole("alert")).toContainText("Installation unavailable");
  expect(writes).toEqual([{}]);
  await install.click();
  await expect(page).toHaveURL(/\/learn\/beta-run$/);
  await expect(page.getByRole("heading", { name: "Choose an audience", exact: true })).toBeVisible();
  expect(writes).toEqual([{}, {}]);
  await page.goto("/explore");
  await page.getByRole("button", { name: "Continue Create your own dojo", exact: true }).click();
  await expect(page).toHaveURL(/\/learn\/beta-run$/);
  expect(writes).toHaveLength(2);
  expect(otherWrites).toEqual([]);
});
