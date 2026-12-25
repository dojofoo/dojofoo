import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { chmod, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, expect } from "@playwright/test";

const ui = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repo = resolve(ui, "../..");
const realAgent = process.argv.includes("--agent");
const evidence = await mkdtemp(join(tmpdir(), "dojofoo-mdx-course-"));
const workspace = join(evidence, "workspace");
await mkdir(workspace);
const env = { ...process.env, DO_NOT_TRACK: "1", DOJOFOO_HOME: join(evidence, "state"), DOJO_PROJECT_ROOT: workspace };
Object.assign(process.env, env);
const require = createRequire(join(repo, "packages/cli/package.json"));
const { createJiti } = require("jiti");
const jiti = createJiti(import.meta.url);
const { add } = await jiti.import(join(repo, "packages/cli/src/commands/add.ts"));
await add(workspace, [join(repo, "courses/how-to-use-dojofoo"), "--master"]);
if (!realAgent) await add(workspace, [join(ui, "test/fixtures/mdx-kata"), "--master"]);
else {
  await mkdir(join(workspace, ".dojo"), { recursive: true });
  await writeFile(join(workspace, ".dojo/runtimes.json"), JSON.stringify({ agent: "codex" }));
}
const socket = createServer().listen(0, "127.0.0.1");
await once(socket, "listening");
const port = socket.address().port;
await new Promise(resolve => socket.close(resolve));
const origin = `http://127.0.0.1:${port}`;
let output = "";
const launch = () => {
  const child = spawn(process.execPath, [join(repo, "packages/cli/dist/index.js"), "ui", "--no-open", "--no-portless", "--port", String(port)],
    { cwd: workspace, env, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.on("data", chunk => { output += chunk; });
  child.stderr.on("data", chunk => { output += chunk; });
  return child;
};
let server = launch();
const stop = async () => {
  if (server.exitCode !== null || server.signalCode !== null) return;
  const exited = once(server, "exit");
  server.kill("SIGTERM");
  await Promise.race([exited, new Promise(resolve => setTimeout(resolve, 5_000))]);
  if (server.exitCode === null && server.signalCode === null) { server.kill("SIGKILL"); await exited; }
};
let browser;
console.log(`MDX course evidence: ${evidence}`);
try {
  await expect.poll(async () => {
    if (server.exitCode !== null) throw new Error(output);
    try { return (await fetch(`${origin}/api/control/courses`)).status; } catch { return 0; }
  }, { timeout: 60_000 }).toBe(200);
  const courses = await fetch(`${origin}/api/control/courses`).then(response => response.json());
  const course = courses.find(item => item.dojo === "how-to-use-dojofoo");
  assert.ok(course, "installed structured course appears in the dashboard");
  const base = `${origin}/api/workspaces/${course.workspaceId}/courses/${course.dojo}/interactive`;
  const snapshot = () => fetch(base).then(response => response.json());
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, recordVideo: { dir: evidence, size: { width: 1440, height: 1000 } } });
  const errors = [];
  let previewRequests = 0;
  page.on("request", request => { if (new URL(request.url()).pathname === "/api/teaching/preview") previewRequests++; });
  page.on("pageerror", error => errors.push(error.message));
  if (!realAgent) await page.route("**/api/v1/workspaces/*/sessions/default", route => route.fulfill({ status: 503, contentType: "application/json",
    body: JSON.stringify({ error: "agent_failed", message: "Mentor unavailable in the offline navigation check." }) }));
  await page.goto(`${origin}/learn/${course.runId}`, { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "How to use dojofoo", exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("region", { name: "Course conversation", exact: true })).toBeVisible();
  await page.screenshot({ path: join(evidence, "course-introduction.png"), fullPage: true });
  const navigation = page.getByRole("navigation", { name: "Main menu", exact: true });
  await expect(navigation.getByRole("button", { name: "Chapter introduction", exact: true })).toHaveCount(0);
  await expect(navigation.getByRole("button", { name: "Course introduction", exact: true })).toHaveCount(0);
  await expect(navigation.getByText("How to use dojofoo", { exact: true })).toBeVisible();
  const initial = await snapshot();
  const lessons = initial.structure.course.children.flatMap(chapter => chapter.children);
  await expect(navigation.getByRole("button", { name: /^Work through and revisit lessons/ })).toBeDisabled();
  await expect(navigation.getByRole("button", { name: /^Material, work, and mentor/ })).toBeDisabled();
  const locked = await fetch(`${base}/sections/${lessons[1].id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: "{}" });
  assert.equal(locked.status, 409, "locked lessons reject direct navigation too");
  const send = async text => {
    const composer = page.getByTestId("authoring-chat-composer").getByRole("textbox");
    await expect(composer).toBeEnabled({ timeout: 90_000 });
    await composer.fill(text); await composer.press("Enter");
  };
  for (const lesson of realAgent ? lessons.slice(0, 1) : lessons) {
    const chapter = initial.structure.course.children.find(chapter => chapter.children.some(entry => entry.id === lesson.id));
    if ((await snapshot()).structure.lesson?.id !== lesson.id) {
      await navigation.getByRole("button", { name: new RegExp(`^${chapter.title}`) }).click();
      await expect.poll(async () => (await snapshot()).structure.state.current).toBe(chapter.children[0].children[0].id);
      if (chapter.children[0].id !== lesson.id) await navigation.getByRole("button", { name: new RegExp(`^${lesson.title}`) }).click();
    }
    await expect.poll(async () => (await snapshot()).structure.state.current).toBe(lesson.children[0].id);
    const showDescription = page.getByRole("button", { name: "Show description", exact: true });
    if (await showDescription.isVisible()) await showDescription.click();
    await expect(page.getByRole("heading", { name: lesson.title, exact: true })).toBeVisible();
    for (let index = 0; index < lesson.children.length - 1; index++) {
      await expect(page.getByRole("button", { name: "Finish lesson", exact: true })).toHaveCount(0);
      if (realAgent && index === 0) await send("Read dojo_context, then use dojo_course_action to advance exactly one slide. Do not finish the lesson. Report the confirmed result briefly.");
      else await page.getByRole("button", { name: "Next slide", exact: true }).click();
      await expect.poll(async () => (await snapshot()).structure.state.current, { timeout: realAgent ? 90_000 : 5_000 }).toBe(lesson.children[index + 1].id);
    }
    await expect.poll(async () => (await snapshot()).structure.state.grants[lesson.id]).toContain("lesson.finish");
    const before = await snapshot();
    assert.ok(!before.structure.state.completed.includes(lesson.id));
    const hooks = before.structure.state.hooks;
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByRole("button", { name: "Finish lesson", exact: true })).toBeVisible({ timeout: 30_000 });
    assert.deepEqual((await snapshot()).structure.state.hooks, hooks, "reload preserves hook outcomes");
    if (lesson === lessons[0]) await page.screenshot({ path: join(evidence, "lesson-window.png"), fullPage: true, animations: "disabled" });
    if (!realAgent && lesson === lessons[0]) {
      await stop(); server = launch();
      await expect.poll(async () => { try { return (await fetch(base)).status; } catch { return 0; } }, { timeout: 30_000 }).toBe(200);
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(page.getByRole("button", { name: "Finish lesson", exact: true })).toBeVisible({ timeout: 30_000 });
      assert.deepEqual((await snapshot()).structure.state.hooks, hooks, "server restart restores grants without running hooks again");
      const stateDirectory = join(workspace, ".dojo/course-runs");
      await chmod(stateDirectory, 0o500);
      try {
        await page.getByRole("button", { name: "Finish lesson", exact: true }).click();
        await expect(page.getByRole("alert").filter({ hasText: /EACCES|permission denied/iu })).toBeVisible();
        await page.screenshot({ path: join(evidence, "failed-save.png"), fullPage: true, animations: "disabled" });
        assert.ok(!(await snapshot()).structure.state.completed.includes(lesson.id));
      } finally { await chmod(stateDirectory, 0o700); }
      console.log("Verified server restart and failed-save recovery");
    }
    if (realAgent) await send("Read dojo_context and use the permitted dojo_course_action to finish this lesson once. Report the confirmed result briefly.");
    else await page.getByRole("button", { name: "Finish lesson", exact: true }).click();
    await expect.poll(async () => (await snapshot()).structure.state.completed.includes(lesson.id), { timeout: realAgent ? 90_000 : 5_000 }).toBe(true);
    if ((await snapshot()).structure.state.notifications.length) {
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
      await expect.poll(async () => (await snapshot()).structure.state.notifications.length).toBe(0);
    }
    const next = lessons[lessons.indexOf(lesson) + 1];
    if (next) await expect.poll(async () => (await snapshot()).structure.state.current).toBe(next.children[0]?.id ?? next.id);
    else await expect(page.getByRole("button", { name: "Lesson finished", exact: true })).toBeDisabled();
    const repeated = await fetch(`${base}/actions`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "lesson.finish", lessonId: lesson.id }) });
    assert.equal(repeated.status, next ? 409 : 200);
    assert.equal((await snapshot()).structure.state.events.filter(event => event.type === "lesson.completed" && event.section === lesson.id).length, 1);
    console.log(`Verified lesson: ${lesson.title}`);
  }
  const final = await snapshot();
  assert.equal(previewRequests, 0, "prepared course navigation does not request Markdown previews");
  assert.equal(final.complete, !realAgent);
  if (realAgent) {
    assert.ok(final.structure.state.events.some(event => event.type === "slide.completed" && event.actor === "agent"));
    assert.ok(final.structure.state.events.some(event => event.type === "lesson.completed" && event.actor === "agent"));
    await writeFile(join(evidence, "conversation.txt"), await page.getByRole("region", { name: "Course conversation", exact: true }).innerText());
  }
  assert.deepEqual(errors, []);
  if (process.env.VITE_DOJO_EVALS === "true") {
    await page.getByRole("button", { name: "Show evals", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Recorded course journey", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Export to Langfuse", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Export is disabled" })).toBeVisible();
    await page.getByRole("button", { name: "Inspect evidence", exact: true }).first().click();
    await expect(page.getByRole("region", { name: "Selected step evidence" })).toBeVisible();
    await page.screenshot({ path: join(evidence, "evals.png"), fullPage: true, animations: "disabled" });
    await page.getByRole("region", { name: "Selected step evidence" }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(evidence, "event-evidence.png"), fullPage: true, animations: "disabled" });
  } else {
    await expect(page.getByRole("button", { name: "Show evals", exact: true })).toHaveCount(0);
  }
  await writeFile(join(evidence, "run.json"), JSON.stringify(final, null, 2));
  if (!realAgent) {
  const kata = courses.find(item => item.dojo === "mdx-kata-example");
  assert.ok(kata);
  const kataBase = `${origin}/api/workspaces/${kata.workspaceId}/courses/${kata.dojo}/interactive`;
  const kataSnapshot = () => fetch(kataBase).then(response => response.json());
  await page.goto(`${origin}/learn/${kata.runId}`, { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Try a check", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Before the exercise", exact: true })).toBeVisible();
  await page.screenshot({ path: join(evidence, "chapter-introduction.png"), fullPage: true, animations: "disabled" });
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByText("First read the objective, then continue to the editor. Introductions do not finish lessons.", { exact: true })).toBeVisible();
  assert.deepEqual((await kataSnapshot()).structure.state.completed, []);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Check work", exact: true }).click();
  await expect.poll(async () => (await kataSnapshot()).structure.state.checks.double?.report?.complete).toBe(false);
  assert.equal((await kataSnapshot()).complete, false);
  await expect(page.getByText(/0 of 1 checks passed/)).toBeAttached();
  await page.getByRole("tab", { name: /double.mjs/ }).click();
  const editor = page.getByRole("textbox", { name: "Code editor", exact: true });
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.insertText("export const double = number => number * 2;");
  await page.getByRole("button", { name: "Check work", exact: true }).click();
  await expect.poll(async () => (await kataSnapshot()).complete).toBe(true);
  await page.screenshot({ path: join(evidence, "editor.png"), fullPage: true });
  await writeFile(join(evidence, "editor-run.json"), JSON.stringify(await kataSnapshot(), null, 2));
  assert.deepEqual(errors, []);
  console.log("Verified editor: failed check, learner edit, passing OnPass completion");
  }
  console.log(JSON.stringify({ status: "passed", realAgent, evidence, lessons: realAgent ? 1 : lessons.length, events: final.structure.state.events.length, route: `/learn/${course.runId}` }));
} finally {
  await writeFile(join(evidence, "server.log"), output);
  await browser?.close();
  await stop();
}
