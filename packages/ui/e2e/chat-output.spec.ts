import type { WebSocketRoute } from "@playwright/test";
import { expect, test } from "./agent-chat.fixture";

const learner = "output-workspace";
const code = "const View = () => <button>Try it</button>;";
/** The saved conversation's first message; the fixture agent echoes it back as Markdown */
const saved = `Try [highlight:L1].\n\n\`\`\`tsx\n${code}\n\`\`\``;
const lessons = [{ name: "first", title: "First lesson", summary: "Try it", state: "ongoing", isCurrent: true }];
const lesson = { dojo: "output", kata: "first", title: "First lesson", briefing: "", code: "export const answer = 0;", starterCode: "export const answer = 0;",
  fileId: "solution", filePath: "first.ts", language: "typescript", introduced: true, checkpointed: false, state: "ongoing", isCurrent: true, result: null, fragments: {}, lessons };
const course = { id: "output", title: "Output course", workspaceId: learner, runId: "output-run", mode: "katas", kata: "first",
  description: "", version: "1.0.0", language: "TypeScript", tags: [], lessons: ["first"] };

test("chat code and check logs keep copy, line references and report text on the lesson page", async ({ page, context, mountAgentChat }) => {
  const writes: string[] = [];
  const mounted = await mountAgentChat(page, { persona: "sensei", workspaceId: learner, files: false, existingSession: saved });
  Object.assign(mounted.runtime.records.find(record => record.id === mounted.sessionId)!, { persona: "sensei", courseId: "output", lessonId: "first" });
  // The lesson socket, answered here: the learner's checks and the notification the server sends when one completes
  const checks: string[] = [];
  let socket: WebSocketRoute | undefined;
  await page.routeWebSocket("**/api/session*", ws => {
    socket = ws;
    ws.onMessage(message => {
      const request = JSON.parse(String(message)) as { id: string; method: string };
      if (request.method === "lesson.check") checks.push(request.id);
    });
  });
  await page.route("**/api/**", route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/v1/") || path === "/api/control/launch-token" || path === "/api/local/setup") return route.fallback();
    // The compiler and the language tools answer over POST without writing anything
    if (path === "/api/teaching/preview") return route.fulfill({ json: { blocks: [] } });
    if (path.endsWith("/diagnostics")) return route.fulfill({ json: [] });
    if (path.endsWith("/completions")) return route.fulfill({ json: { from: 0, options: [] } });
    if (request.method() !== "GET") writes.push(path);
    if (path === "/api/control/courses") return route.fulfill({ json: [{ workspaceId: learner, runId: course.runId, dojo: "output", title: course.title, kata: "first", mode: "katas", workspaceName: "Output", selected: true, sessions: [] }] });
    if (path === `/api/control/learning-sessions/${course.runId}`) return route.fulfill({ json: course });
    // Check saves the learner's file first, as the server answers it
    if (request.method() === "PUT" && path.endsWith("/lessons/first/files/solution")) return route.fulfill({ json: { type: "lesson-files", id: "solution", attributes: { content: request.postDataJSON().content } } });
    if (path.endsWith("/lessons/first")) return route.fulfill({ json: lesson });
    return route.fulfill({ status: 404 });
  });
  await page.goto(`/learn/${course.runId}`);
  const chat = page.getByTestId("chat-pane");

  // The learner's message and the assistant's echo both show the code block; the echo's copies its source
  await expect(chat.getByText("Echo: Try", { exact: false })).toBeVisible({ timeout: 15_000 });
  const copy = chat.getByRole("button", { name: "Copy code", exact: true }).last();
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(page.url()).origin });
  await copy.click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(code);

  // A line reference flashes that line in the editor
  await chat.getByRole("button", { name: "Highlight line 1", exact: true }).last().click();
  await expect(page.locator(".ui-ed-line-flash").first()).toBeVisible();

  // The learner's own check becomes a card whose details keep every result and the assertion message
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect.poll(() => checks.length).toBe(1);
  socket!.send(JSON.stringify({ jsonrpc: "2.0", method: "lesson.check.completed", params: { lesson, checkId: checks[0],
    observation: { id: "learner-1", attempt: 1, codeChanged: true, diff: "", report: { passed: 1, failed: 1, skipped: 0, total: 2, complete: true, tests: [
      { name: "keeps the input", status: "passed", suite: [], failureMessages: [] },
      { name: "handles an empty list", status: "failed", suite: [], failureMessages: ["Expected [] but received undefined. Return an empty list when there are no positive values; keep the original input unchanged."] },
    ] } } } }));
  const output = chat.getByRole("region", { name: "1/2 lesson checks passed", exact: true });
  if (!await output.isVisible()) await chat.getByRole("button", { name: /^Worked/ }).last().click();
  const verify = chat.getByRole("button", { name: /^dojo_lesson_verify/ }).last();
  if (await verify.getAttribute("aria-expanded") === "false") await verify.click();
  await expect(output).toBeVisible();
  await expect(output).toContainText("✓ keeps the input");
  await expect(output).toContainText("× handles an empty list");
  await expect(output).toContainText("Expected [] but received undefined");
  await page.screenshot({ path: test.info().outputPath("chat-output-desktop.png"), animations: "disabled" });

  // On a phone the chat opens over the lesson without widening the page
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Show chat", exact: true }).click();
  await output.scrollIntoViewIfNeeded();
  await expect(output).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath("chat-output-phone.png"), animations: "disabled" });
  // The only write was Check saving the unchanged file
  expect(writes).toEqual([expect.stringMatching(/\/lessons\/first\/files\/solution$/u)]);
});
