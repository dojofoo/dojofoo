import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { chromium, expect } from "@playwright/test";
import { checkMounts } from "./mounts.mjs";
import { testProvider } from "./provider.mjs";

async function port() {
  const socket = createServer().listen(0, "127.0.0.1");
  await once(socket, "listening");
  const value = socket.address().port;
  socket.close();
  return String(value);
}

async function ask(page, message) {
  const picker = page.getByRole("combobox", { name: "Model", exact: true });
  if (!(await picker.innerText()).includes("Dojo test model")) {
    await picker.click();
    await page.getByRole("option", { name: /Dojo test model/ }).click();
  }
  await expect(picker).toContainText("Dojo test model");
  await page.getByRole("textbox", { name: "Message" }).fill(message);
  await page.getByRole("button", { name: "Send", exact: true }).click();
}

test("install, practice, ask Sensei, update, resume and remove in Pi Roam", { timeout: 180_000 }, async t => {
  const scratch = mkdtempSync(join(tmpdir(), "dojo-roam-"));
  const workspace = join(scratch, "workspace");
  const dir = join(scratch, "pi");
  const env = { ...process.env, HOST: "127.0.0.1", DO_NOT_TRACK: "1", DOJOFOO_HOME: join(scratch, "state"), DOJO_PROJECT_ROOT: workspace };
  // The course starts its own node --test. Nested runner contexts skip its files.
  delete env.NODE_TEST_CONTEXT;
  env.TMPDIR = scratch;
  const roam = (...args) => execFileSync(process.env.PI_ROAM_BIN || "pi-roam", ["--dir", dir, ...args],
    { env, encoding: "utf8", stdio: "pipe", timeout: 30_000 });
  const provider = await testProvider();
  mkdirSync(workspace);
  mkdirSync(dir);
  writeFileSync(join(workspace, "AGENTS.md"), "PRIVATE_WORKSPACE_SENTINEL");
  writeFileSync(join(dir, "models.json"), JSON.stringify(provider.config));
  const uiPort = await port();
  const url = "http://127.0.0.1:" + uiPort;
  const cli = process.env.ROAM_TEST_CLI || resolve(import.meta.dirname, "../../../packages/cli/dist/index.js");
  const lock = join(env.DOJOFOO_HOME, "ui.lock");
  const ui = spawn(process.execPath, [cli, "ui", "--no-open", "--no-portless", "--port", uiPort],
    { env, cwd: workspace, stdio: "ignore" });
  let browser;
  t.after(async () => {
    await browser?.close();
    try { roam("stop"); } finally {
      provider.close();
      if (ui.exitCode === null && ui.signalCode === null) {
        const stopped = once(ui, "exit", { signal: AbortSignal.timeout(30000) });
        ui.kill("SIGTERM");
        await stopped;
      }
      if (existsSync(lock)) {
        const daemon = JSON.parse(readFileSync(lock, "utf8"));
        if (daemon.url === url && daemon.pid !== ui.pid && daemon.pid !== process.pid) {
          process.kill(daemon.pid, "SIGTERM");
          await expect.poll(() => existsSync(lock)).toBe(false);
        }
      }
      rmSync(scratch, { recursive: true, force: true });
    }
  });
  await expect.poll(async () => fetch(url + "/api/health").then(r => r.ok, () => false), { timeout: 15000 }).toBe(true);
  Object.assign(env, { DOJO_CLI: cli });
  const link = roam("start", "--port", "0").match(/http:\/\/127\.0\.0\.1:\d+\/\S*/)?.[0];
  if (!link) throw Error("No local Roam sign-in link");
  const origin = new URL(link).origin;
  roam("plugin", "install", process.env.ROAM_PLUGIN || resolve(import.meta.dirname, ".."), "--yes");
  browser = await chromium.launch({ channel: process.env.ROAM_BROWSER });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const screen = async name => {
    if (!process.env.ROAM_SHOTS) return;
    await page.evaluate(async () => {
      await document.fonts.ready;
      await document.activeViewTransition?.finished;
      await Promise.allSettled(document.getAnimations().filter(a => Number.isFinite(a.effect?.getComputedTiming().endTime)).map(a => a.finished));
    });
    await page.screenshot({ path: join(process.env.ROAM_SHOTS, name + ".png") });
  };
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  try { await page.goto(link); } catch { throw Error("Local sign-in failed"); }
  const home = page.getByRole("button", { name: "Courses", exact: true })
    .or(page.getByRole("link", { name: "Dojo.foo Courses" }));
  await home.waitFor();
  await expect(page.getByRole("button", { name: "Show me around" })).toBeVisible();
  await screen("home");
  await home.click();
  await page.getByText("No courses yet").waitFor();
  expect(page.frames()).toHaveLength(1);
  await screen("library");
  await page.getByText("Explore courses", { exact: true }).click();
  await page.getByText("Touch typing", { exact: true }).waitFor();
  await screen("explore");
  await page.getByRole("button", { name: "Details Touch typing", exact: true }).click();
  await page.getByRole("heading", { name: "Touch typing", exact: true }).first().waitFor();
  await screen("preview");
  await expect(page).toHaveURL(origin + "/-/course/touch-typing?app=dojo.foo.app");
  await page.goBack();
  await expect(page.getByRole("button", { name: "Details Touch typing" })).toBeVisible();
  await expect(page).toHaveURL(origin + "/-/explore?app=dojo.foo.app");
  await page.goForward();
  await expect(page.getByRole("button", { name: "Install course" })).toBeVisible();
  const [sprite] = await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname.startsWith("/x/dojo.foo/figure/"), { timeout: 80000 }),
    (async () => {
      await page.getByRole("button", { name: "Install course" }).click();
      await page.getByRole("button", { name: "Continue", exact: true }).click({ timeout: 65000 });
    })(),
  ]);
  const drill = page.frameLocator("iframe").getByRole("textbox", { name: /^Type / });
  await drill.waitFor();
  expect(sprite.status()).toBe(200);
  expect(sprite.headers()["content-type"]).toContain("image/svg+xml");
  expect(sprite.headers()["content-security-policy"]).toContain("sandbox");
  expect(page.frames().slice(1).map(item => item.url())).toEqual([url + "/api/interactive/activity"]);
  await screen("lesson");
  const lessonAddress = page.url();
  await page.reload();
  await drill.waitFor();
  await page.goBack();
  await expect(page).toHaveURL(origin + "/-/explore?app=dojo.foo.app");
  await expect(page.getByRole("heading", { name: "Find your next course" })).toBeVisible();
  await page.goForward();
  await drill.waitFor();
  await expect(page).toHaveURL(lessonAddress);
  const line = (await drill.getAttribute("aria-label")).slice(5);
  const focus = page.frameLocator("iframe").getByRole("button", { name: "Click to focus" });
  if (await focus.isVisible()) await focus.click();
  await drill.click();
  await page.keyboard.type(line, { delay: 95 });
  await page.getByText(/wpm · 100%/).first().waitFor();
  await expect(page.getByRole("textbox", { name: "Message" })).toBeEmpty();
  await ask(page, "What should I practice?");
  await page.getByText("Course context verified.", { exact: true }).filter({ visible: true }).waitFor();
  await expect(page.getByText("Rest your index fingers on F and J.", { exact: true })).toBeVisible();
  await expect(page.getByText("Can you feel the two raised keys?", { exact: true }).last()).toBeVisible();
  expect(provider.requests.length).toBe(4);
  for (const request of provider.requests) {
    expect(request.tools.map(tool => tool.function.name).sort()).toEqual(["ask_question", "dojo_a2ui", "dojo_context"]);
    expect(request.messages[0].content).toContain("Dojofoo Sensei");
    expect(request.messages[0].content).toContain("# Interactive teaching");
    expect(request.messages[0].content).toContain("dojo_roam");
    expect(request.messages[0].content).not.toContain("dojo_kata");
    expect(JSON.stringify(request)).not.toMatch(/PRIVATE_WORKSPACE_SENTINEL|AGENTS\.md|codemode|native file and shell tools/);
  }
  expect(JSON.stringify(provider.requests[1].messages.at(-1))).toContain("Find the anchors");
  const lesson = JSON.parse(provider.requests[1].messages.at(-1).content).lesson;
  expect(lesson).not.toHaveProperty("practiceToken");
  expect(lesson.availableActions).toEqual(["practice.map"]);
  await screen("conversation");
  await page.getByRole("button", { name: "Where it works" }).click();
  const locationPicker = page.getByRole("dialog", { name: "Search commands and places" });
  await expect(locationPicker).toBeVisible();
  await screen("location");
  await page.keyboard.press("Escape");
  await expect(locationPicker).toBeHidden();
  await page.getByRole("textbox", { name: "Message" }).click();
  await expect(page).toHaveURL(lessonAddress);
  // Capture writes inside the disposable browser, leaving the machine's clipboard untouched.
  await page.evaluate(() => {
    window.writes = [];
    navigator.clipboard.writeText = async value => { window.writes.push(value); };
  });
  const copy = page.getByRole("button", { name: "Copy", exact: true });
  await copy.click();
  await expect(copy).toHaveAttribute("title", /Copied/);
  await screen("copied");
  await page.getByRole("button", { name: "Copy answer" }).last().click();
  const writes = await page.evaluate(() => window.writes);
  expect(writes[0].trim()).toBe('const practice = "anchors";');
  expect(writes[1]).toContain("Course context verified.");
  await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw Error("Permission denied"); }; });
  await copy.click();
  await expect(copy).toHaveAttribute("title", /Could not copy/);
  await screen("copy-failed");
  await page.getByRole("button", { name: "Finger progress" }).click();
  await page.getByRole("group", { name: "Select a practice region" }).waitFor();
  await screen("finger-progress");
  await page.getByRole("region", { name: "Finger progress" }).getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("radio", { name: /Both keys/ }).click();
  await screen("question");
  const answer = page.getByRole("button", { name: "Send", exact: true }).filter({ visible: true }).first();
  if (await answer.isEnabled()) await answer.click();
  await page.getByText("Answer received.", { exact: true }).waitFor();
  const answerParts = provider.requests.at(-1).messages.at(-1).content;
  expect(answerParts.some(part => part.text === "Both keys")).toBe(true);
  const name = answerParts[0].text.match(/name="([^"]+)"/)?.[1];
  expect(name).toBeTruthy();
  await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
  await page.getByRole("textbox", { name: "Message" }).focus();
  await page.keyboard.press("Meta+k");
  await page.getByText("Inspect Sensei", { exact: true }).click();
  await page.getByText("Direct tools · 3", { exact: true }).waitFor();
  await page.getByText("Course context verified.", { exact: true }).filter({ visible: true }).waitFor();
  await screen("tools");
  await page.getByRole("textbox", { name: "Message" }).focus();
  await page.keyboard.press("Meta+k");
  await page.getByRole("dialog").getByText("Context", { exact: true }).click();
  await expect(page.getByRole("tab", { name: "Context" })).toHaveAttribute("aria-selected", "true");
  await page.getByText(/Dojofoo Sensei/).first().waitFor();
  await screen("context");
  await page.goBack();
  await expect(page).toHaveURL(lessonAddress);
  await page.getByText("Course context verified.", { exact: true }).filter({ visible: true }).waitFor();
  await page.setViewportSize({ width: 850, height: 800 });
  const composer = page.getByRole("textbox", { name: "Message" });
  await expect(composer).toBeHidden();
  await page.getByRole("button", { name: "Show chat" }).click();
  await expect(composer).toBeVisible();
  await screen("drawer");
  await page.getByRole("button", { name: "Close chat" }).click();
  await expect(composer).toBeHidden();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(composer).toBeVisible();
  expect(provider.requests.length).toBe(5);
  const standalone = await browser.newPage();
  const library = await fetch(url + "/api/control/courses");
  expect(library.status).toBe(200);
  const courses = await library.json();
  expect(courses.map(course => course.dojo)).toEqual(["touch-typing"]);
  const [course] = courses;
  expect(lessonAddress).toBe(origin + "/-/learn/" + course.runId + "?app=dojo.foo.app");
  await standalone.goto(url + "/learn/" + course.runId);
  await standalone.getByText(/wpm · 100%/).first().waitFor();
  await standalone.close();
  await page.goto(origin + "/?app=pi.coding.app");
  for (const folder of ["Courses", "Touch typing"]) {
    await page.getByRole("button", { name: "Show what is in " + folder, exact: true }).click();
  }
  await page.getByRole("button", { name: "Actions for Sensei · Touch typing" }).click();
  await page.getByText("Open in Dojo.foo", { exact: true }).click();
  await expect(page).toHaveURL(lessonAddress);
  await page.getByText("Course context verified.", { exact: true }).filter({ visible: true }).waitFor();
  await drill.waitFor();
  await checkMounts({ cli, browser, url, env, scratch, port: await port() });
  await page.getByRole("link", { name: "Home" }).click();
  await home.click();
  const actions = page.getByRole("button", { name: "Actions for Touch typing" });
  await page.getByRole("button", { name, exact: true }).click();
  await page.getByText("Profile", { exact: true }).first().click();
  await page.getByRole("heading", { name, exact: true }).waitFor();
  await screen("profile");
  await page.getByRole("link", { name: "Home" }).click();
  await home.click();
  await page.getByRole("button", { name, exact: true }).click();
  await page.getByText("Settings", { exact: true }).first().click();
  const settings = page.getByRole("dialog");
  await expect(settings).toContainText("Editor");
  await page.getByRole("switch", { name: "Dark mode" }).click();
  await page.getByRole("radio", { name: "OpenClaw" }).click();
  await page.getByRole("radio", { name: "One Dark Pro Darker" }).click();
  await page.getByText("merge.test.ts", { exact: true }).click();
  await page.getByText("vitest", { exact: false }).first().waitFor();
  await screen("appearance");
  await settings.getByRole("link", { name: "Profile", exact: true }).click();
  await page.getByRole("button", { name: "Upload photo" }).waitFor();
  await settings.locator('input[type="file"]').setInputFiles({
    name: "sample.png", mimeType: "image/png", buffer: await page.screenshot(),
  });
  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.getByRole("button", { name: "Save photo" }).click();
  await page.getByText("Photo updated").waitFor();
  await screen("avatar");
  await page.keyboard.press("Escape");
  await settings.waitFor({ state: "hidden" });
  await page.getByRole("button", { name, exact: true }).click();
  await page.getByText("Settings", { exact: true }).first().click();
  await expect(settings.getByRole("radio", { name: "OpenClaw" })).toBeChecked();
  await expect(settings.getByRole("radio", { name: "One Dark Pro Darker" })).toBeChecked();
  await settings.getByRole("link", { name: "Profile", exact: true }).click();
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await page.getByText("Photo removed").waitFor();
  await page.keyboard.press("Escape");
  await settings.waitFor({ state: "hidden" });
  await expect(page.getByRole("link", { name: /^Touch typing/ })).toHaveJSProperty("href", lessonAddress);
  await actions.click();
  await page.getByRole("menuitem", { name: "Update" }).click();
  await page.getByText("Touch typing is up to date.").waitFor({ timeout: 65000 });
  await page.getByRole("link", { name: /^Touch typing/ }).click();
  await page.getByText(/wpm · 100%/).first().waitFor();
  await page.getByText("Course context verified.", { exact: true }).filter({ visible: true }).waitFor();
  await page.getByRole("button", { name: "Show settings" }).click();
  await page.getByText("Content settings", { exact: true }).first().waitFor();
  await screen("settings");
  await page.goto(origin + "/?app=dojo.foo.app");
  await actions.click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByText("No courses yet").waitFor();
  const stopped = once(ui, "exit");
  ui.kill("SIGTERM");
  await stopped;
  await page.getByText("Explore courses", { exact: true }).click();
  const offline = page.getByRole("heading", { name: "Something went wrong" });
  await offline.waitFor();
  await screen("offline");
  await page.getByRole("button", { name: "Inspect Dojo Tools" }).click();
  await page.getByRole("button", { name: "Back to courses" }).click();
  // Simulate an existing server whose health check is unavailable.
  writeFileSync(lock, JSON.stringify({ pid: process.pid, url }));
  try {
    await page.getByRole("button", { name: "Start Dojo" }).click();
    await page.getByText(/Dojo is already running/).first().waitFor();
    await screen("busy");
  } finally { rmSync(lock, { force: true }); }
  const other = await context.newPage();
  await other.goto(page.url());
  await other.getByRole("button", { name: "Start Dojo" }).waitFor();
  await page.getByRole("button", { name: "Start Dojo" }).click();
  for (const tab of [page, other]) {
    await expect(tab).toHaveURL(origin + "/-/explore?app=dojo.foo.app");
    await tab.getByRole("button", { name: "Details Touch typing" }).waitFor();
  }
  await other.close();
  await screen("reconnected");
  await page.getByRole("link", { name: "Courses", exact: true }).click();
  await page.getByText("No courses yet").waitFor();

  // Use locally authored fixtures so course execution needs no second provider or remote media.
  const install = (id, manifest, files) => {
    const source = join(scratch, id);
    for (const [file, body] of Object.entries(files)) {
      mkdirSync(join(source, file, ".."), { recursive: true });
      writeFileSync(join(source, file), body);
    }
    writeFileSync(join(source, "dojo.yaml"), `name: ${id}\nversion: 1.0.0\ndescription: Practice\n${manifest}\n`);
    execFileSync(process.execPath, [cli, "add", source], { cwd: workspace, env, stdio: "pipe" });
  };
  install("video", "mode: interactive\ntitle: Video lesson\nlessons: intro.json", {
    "sample.webm": readFileSync(resolve(import.meta.dirname, "../../../packages/uix/public/fixtures/lesson-video.webm")),
    "intro.json": JSON.stringify({ id: "intro", title: "Video lesson", steps: [
      { type: "present", id: "watch", title: "Watch", content: '<Video title="Sample" src="sample.webm" />' },
    ] }),
  });
  await page.reload();
  await page.getByRole("link", { name: /^Video lesson/ }).click();
  const video = page.locator("video");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => video.evaluate(v => v.currentTime)).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.getByRole("slider", { name: "Seek" }).click();
  await expect.poll(() => video.evaluate(v => v.currentTime)).toBeCloseTo(1, 1);
  await screen("video");
  await page.getByRole("button", { name: "Enter fullscreen" }).click();
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
  await page.getByRole("button", { name: "Exit fullscreen" }).click();

  install("double", "test: node {template}\nrunner:\n  adapter: exit-code\nchapters:\n  - id: foundations\n    title: Foundations\n    path: lessons/start\n    lessons:\n      - id: start\n        template: lessons/start/kata.cjs\n  - id: advanced\n    title: Advanced\n    path: lessons/followup\n    lessons:\n      - id: followup\n        template: lessons/followup/kata.cjs", {
    "DOJO.md": "Teach the learner.",
    "lessons/followup/README.md": "Another lesson.",
    "lessons/followup/SENSEI.md": "Ask a question.",
    "lessons/followup/kata.cjs": "exports.triple = () => 0; // LATER_FILE_SENTINEL",
    "lessons/followup/kata.test.cjs": "require('node:assert/strict').equal(require('./kata.cjs').triple(3), 9);",
    "lessons/start/README.md": "Double the number.",
    "lessons/start/SENSEI.md": "Give hints.",
    "lessons/start/kata.cjs": "exports.double = () => 0;",
    "lessons/start/kata.test.cjs": "require('node:assert/strict').equal(require('./kata.cjs').double(3), 6);",
  });
  await page.goto(origin + "/?app=dojo.foo.app");
  await page.getByRole("link", { name: /^Double/ }).click();
  const editor = page.getByRole("textbox", { name: "Code editor" });
  await editor.waitFor();
  const check = page.getByRole("button", { name: "Check", exact: true });
  await check.click();
  await page.getByText(/0 of 1 checks passed/).waitFor();
  await screen("failed-check");
  await ask(page, "Explain my latest check.");
  await page.getByText("Check received.", { exact: true }).waitFor();
  const prior = provider.requests.at(-1);
  expect(prior.messages[0].content).toContain("Give hints.");
  expect(prior.messages[0].content).toContain("L1: exports.double = () => 0;");
  expect(prior.tools.map(tool => tool.function.name).sort()).toEqual(["ask_question", "dojo_a2ui", "dojo_context", "dojo_lesson_complete", "dojo_lesson_verify"]);
  expect(JSON.stringify(prior)).not.toMatch(/PRIVATE_WORKSPACE_SENTINEL|AGENTS\.md|Find the anchors|exports.triple/);
  const [metadata, file] = prior.messages.at(-1).content.split("\n\n");
  expect(JSON.parse(metadata)).toMatchObject({ course: { id: "double" }, learner: { latestCheck: { failed: 1, total: 1 } } });
  expect(file).toContain("L1: exports.double = () => 0;");
  await page.getByText("kata.cjs", { exact: true }).first().click();
  async function editAndAsk(source, enter) {
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.insertText(source);
    if (enter) await cancelBack(page, screen, "lesson");
    else {
      // Inspecting a kata must keep the same session and still save the edit before sending.
      await page.getByRole("textbox", { name: "Message" }).focus();
      await page.keyboard.press("Meta+k");
      await page.getByText("Inspect Sensei", { exact: true }).click();
      await page.getByText("Direct tools · 5", { exact: true }).waitFor();
      await screen("kata-tools");
    }
    const start = provider.requests.length;
    const message = page.getByRole("textbox", { name: "Message" });
    await message.fill("Test my code.");
    if (enter) {
      const connection = readFileSync(lock);
      rmSync(lock);
      try {
        await message.press("Enter");
        await page.getByRole("heading", { name: "Something went wrong" }).waitFor();
      } finally { writeFileSync(lock, connection); }
      await expect(message).toHaveText(/Test my code/);
      expect(provider.requests).toHaveLength(start);
      await message.press("Enter");
    }
    else await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByText("Checked your file.", { exact: true })).toHaveCount(enter ? 1 : 2, { timeout: 20000 });
    if (!enter) {
      await page.getByText("Back to lesson", { exact: true }).click();
      await editor.waitFor();
    }
    const turns = provider.requests.slice(start);
    expect(turns).toHaveLength(3);
    expect(JSON.stringify(turns[0].messages)).toContain("L1: " + source);
    expect(JSON.parse(turns[1].messages.at(-1).content)).toMatchObject({ failed: enter ? 1 : 0, total: 1 });
    return turns[2].messages.at(-1).content;
  }
  expect(await editAndAsk("exports.double = n => n < 3 ? 0 : n + 2;", true)).toContain("Check the saved kata successfully");
  await expect(page.getByText("What would you like to do next?")).toHaveCount(0);
  await screen("editor");
  expect(await editAndAsk("exports.double = n => n * 2;", false)).toContain("Choice offered");
  await page.getByText("What would you like to do next?", { exact: true }).first().waitFor();
  await expect(page.getByRole("navigation", { name: "Main menu" })).toContainText("50%");
  await screen("passed-check");
  await page.getByRole("radio", { name: "Move on" }).click();
  await page.getByText("LATER_FILE_SENTINEL", { exact: false }).first().waitFor();
  await expect(page.getByText("Checked your file.", { exact: true })).toHaveCount(0);
  await screen("next-lesson");
  await page.goto(origin + "/?app=pi.coding.app");
  for (const folder of ["Double", "C01 · Foundations", "L01 · Start"]) {
    await page.getByRole("button", { name: "Show what is in " + folder, exact: true }).click();
  }
  await page.getByRole("link", { name: /Sensei · L01 · Start/ }).click();
  const toolbar = page.getByRole("link", { name: "Open in Dojo.foo" });
  await toolbar.waitFor();
  await screen("coding-toolbar");
  await toolbar.click();
  await expect(page).toHaveURL(/\/learn\/[a-f0-9-]+\/start\?app=dojo.foo.app$/);
  await page.getByText("Checked your file.", { exact: true }).first().waitFor();
  // The MDX editor has its own save/check path. Only its OnPass hook finishes this lesson.
  const workshop = join(scratch, "workshop");
  cpSync(resolve(import.meta.dirname, "../../../packages/ui/test/fixtures/mdx-kata"), workshop, { recursive: true });
  execFileSync(process.execPath, [cli, "add", workshop], { cwd: workspace, env, stdio: "pipe" });
  await page.goto(origin + "/?app=dojo.foo.app");
  await page.getByRole("link", { name: /^MDX editor example/ }).click();
  for (const text of ["Open the example lesson", "One lesson demonstrates", "First read the objective"]) {
    await page.getByText(text, { exact: false }).first().waitFor();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
  }
  const checkWork = page.getByRole("button", { name: "Check work" });
  await checkWork.click();
  await page.getByText(/0 of 1 checks passed/).waitFor();
  await page.getByText(/double returns twice its input/).first().waitFor();
  await screen("workshop-failure");
  await page.getByRole("tab", { name: /double.mjs/ }).click();
  await page.getByText("0%", { exact: true }).first().waitFor();
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText("export const double = n => n * 2;");
  await checkWork.click();
  await page.getByText(/1 of 1 checks passed/).waitFor();
  await page.getByText("100%", { exact: true }).first().waitFor();
  await screen("workshop");
  await page.goto(origin + "/?app=dojo.foo.app");
  await checkDraft({ page, provider, url, origin, screen, lock });
  expect(errors).toEqual([]);
});

async function cancelBack(page, screen, kind) {
  const address = page.url();
  await page.goBack();
  const dialog = page.getByRole("dialog", { name: "Leave this " + kind + "?" });
  await expect(dialog).toBeVisible();
  await screen("leave-" + kind);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page).toHaveURL(address);
  await expect(dialog).toBeHidden();
}

async function checkDraft({ page, provider, url, origin, screen, lock }) {
  const otherDraft = await (await fetch(url + "/api/control/authoring", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "OTHER_DRAFT_SENTINEL" }),
  })).json();
  await page.getByText("New course", { exact: true }).click();
  await page.getByRole("textbox", { name: "Code editor" }).waitFor();
  await page.getByRole("textbox", { name: "Message" }).waitFor();
  await screen("author");
  const start = provider.requests.length;
  await ask(page, "Suggest a new introduction.");
  await page.getByText("Draft suggestion ready.", { exact: true }).first().waitFor();
  const turns = provider.requests.slice(start);
  expect(turns.length).toBe(5);
  for (const turn of turns) {
    expect(turn.tools.map(tool => tool.function.name).sort()).toEqual(["dojo_draft", "dojo_propose"]);
    expect(turn.messages[0].content).toContain("Dojofoo Kyoshi");
    expect(JSON.stringify(turn)).not.toMatch(/PRIVATE_WORKSPACE_SENTINEL|OTHER_DRAFT_SENTINEL|AGENTS\.md/);
  }
  expect(turns[1].messages.at(-1).content).toContain("README.md");
  expect(turns[2].messages.at(-1).content).toContain("Choose a file listed in this draft");
  expect(turns[3].messages.at(-1).content).toContain("Introduce the course");
  const drafts = await (await fetch(url + "/api/control/authoring")).json();
  const selected = drafts.find(draft => draft.name === "New course");
  await expect(page).toHaveURL(origin + "/-/authoring/" + selected.workspaceId + "?app=dojo.foo.app");
  const contentsFile = async (id, name) => (await (await fetch(url + "/api/authoring/files/" + name + "?workspace=" + id)).json()).content;
  const contents = id => contentsFile(id, "README.md");
  await page.getByRole("textbox", { name: "Message" }).focus();
  await page.keyboard.press("Meta+k");
  await page.getByText("Inspect Kyoshi", { exact: true }).click();
  await page.getByText("Direct tools · 2", { exact: true }).waitFor();
  await page.getByRole("tab", { name: "Context" }).click();
  await page.getByText(/Dojofoo Kyoshi/).first().waitFor();
  await screen("kyoshi-context");
  await page.getByRole("button", { name: "Back to draft" }).click();
  await screen("suggestion");
  await page.getByRole("button", { name: "Review in editor" }).click();
  const save = page.getByRole("button", { name: "Save", exact: true });
  await save.waitFor();
  expect(await contents(selected.workspaceId)).not.toContain("Build a weather station.");
  await screen("review");
  await cancelBack(page, screen, "draft");
  await page.getByRole("button", { name: "Review in editor" }).click();
  await page.getByText(/This file has changed/).waitFor();
  const original = await contents(selected.workspaceId);
  const saveOutside = async content => {
    const response = await fetch(url + "/api/authoring/files/README.md?workspace=" + selected.workspaceId, {
      method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ content }),
    });
    expect(response.ok).toBe(true);
  };
  await saveOutside(original + "Another editor's note.\n");
  await save.click();
  await page.getByRole("alert").filter({ hasText: "This file changed elsewhere" }).waitFor();
  expect(await contents(selected.workspaceId)).toContain("Another editor's note.");
  await screen("conflict");
  await saveOutside(original);
  const connection = readFileSync(lock);
  rmSync(lock);
  try {
    await save.click();
    await page.getByRole("heading", { name: "Something went wrong" }).waitFor();
  } finally { writeFileSync(lock, connection); }
  await save.waitFor();
  expect(await contents(selected.workspaceId)).toBe(original);
  await screen("draft-reconnected");
  await save.click();
  await expect.poll(() => contents(selected.workspaceId)).toContain("Build a weather station.");
  expect(await contents(otherDraft.workspaceId)).not.toContain("Build a weather station.");
  await screen("saved");
  await page.getByRole("button", { name: "Default actions" }).click();
  await page.getByRole("menuitem", { name: "New lesson" }).click();
  await page.getByRole("button", { name: "Trial", exact: true }).waitFor();
  await page.getByText("dojo.yaml", { exact: true }).first().click();
  await page.getByRole("button", { name: "Close dojo.yaml" }).waitFor();
  const draftEditor = page.getByRole("textbox", { name: "Code editor" });
  await draftEditor.focus();
  await page.keyboard.press("Control+Home");
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowDown");
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.insertText("Create a forecast.");
  await save.click();
  await expect.poll(() => contentsFile(selected.workspaceId, "dojo.yaml")).toContain("Create a forecast.");
  await page.getByText("kata.ts", { exact: true }).first().click();
  const [trial] = await Promise.all([page.waitForEvent("popup"), page.getByRole("button", { name: "Trial", exact: true }).click()]);
  await trial.getByRole("textbox", { name: "Message" }).waitFor({ timeout: 15000 });
  expect(new URL(trial.url()).origin).toBe(origin);
  expect(new URL(trial.url()).pathname).toMatch(/^\/-\/learn\/[^/]+\/[^/]+$/);
  await expect(trial.getByText("Sensei", { exact: true }).first()).toBeVisible();
  await expect(trial.getByText("Draft suggestion ready.")).toHaveCount(0);
  await trial.goto(trial.url().replace("/-/learn/", "/-/~trial/"));
  await trial.getByRole("textbox", { name: "Message" }).waitFor();
  await trial.close();
  const [second] = await Promise.all([page.waitForEvent("popup"), page.getByRole("button", { name: "Trial", exact: true }).click()]);
  await second.getByRole("textbox", { name: "Message" }).waitFor({ timeout: 15000 });
  await second.close();
  const library = await fetch(url + "/api/control/courses");
  expect(library.status).toBe(200);
  expect((await library.json()).some(item => item.dojo === "new-course")).toBe(false);
  await page.goto(origin + "/?app=dojo.foo.app");
  await page.getByRole("link", { name: /OTHER_DRAFT_SENTINEL/ }).click();
  await page.getByRole("textbox", { name: "Message" }).waitFor();
  await expect(page.getByText("Draft suggestion ready.")).toHaveCount(0);
  await page.goto(origin + "/?app=dojo.foo.app");
  await page.getByRole("link", { name: "New course", exact: true }).click();
  await page.getByText("Draft suggestion ready.", { exact: true }).first().waitFor();
}
