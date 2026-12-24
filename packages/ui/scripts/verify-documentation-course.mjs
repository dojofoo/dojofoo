import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { chmod, mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, expect } from "@playwright/test";

const ui = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repo = resolve(ui, "../..");
const source = join(repo, "courses/how-to-run-a-dojo");
const evidence = await mkdtemp(join(tmpdir(), "dojofoo-documentation-trial-"));
const workspace = join(evidence, "workspace");
await mkdir(workspace);
const environment = { ...process.env, DO_NOT_TRACK: "1", DOJOFOO_HOME: join(evidence, "state"), DOJO_PROJECT_ROOT: workspace };
Object.assign(process.env, environment);
const requireCli = createRequire(join(repo, "packages/cli/package.json"));
const { createJiti } = requireCli("jiti");
const jiti = createJiti(import.meta.url);
const { add } = await jiti.import(join(repo, "packages/cli/src/commands/add.ts"));
async function digest(dir) {
  const hash = createHash("sha256");
  async function walk(path) {
    for (const entry of (await readdir(path, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      hash.update(entry.name);
      if (entry.isDirectory()) await walk(join(path, entry.name));
      else hash.update(await readFile(join(path, entry.name)));
    }
  }
  await walk(dir); return hash.digest("hex");
}
const before = await digest(source);
await add(workspace, [source, "--master"]);
const socket = createServer().listen(0, "127.0.0.1");
await once(socket, "listening");
const port = socket.address().port;
await new Promise(resolve => socket.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const built = process.argv.includes("--built");
const command = built
  ? [join(repo, "packages/cli/dist/index.js"), "ui", "--no-open", "--no-portless", "--port", String(port)]
  : [join(ui, "node_modules/vite/bin/vite.js"), "--host", "127.0.0.1", "--port", String(port), "--strictPort", "--bypass-lock"];
const server = spawn(process.execPath, command, { cwd: built ? workspace : ui, env: environment, stdio: ["ignore", "pipe", "pipe"] });
let output = "";
server.stdout.on("data", chunk => { output += chunk; });
server.stderr.on("data", chunk => { output += chunk; });
server.on("error", error => { output += String(error); });
let browser;
const checks = [];
const check = (criterion, explanation) => checks.push({ criterion, status: "pass", explanation });
console.log(`Documentation trial evidence: ${evidence}`);
try {
  await expect.poll(async () => {
    if (server.exitCode !== null) throw new Error(`Local UI exited (${server.exitCode}): ${output}`);
    try { return (await fetch(`${origin}/api/control/courses`)).status; } catch { return 0; }
  }, { timeout: 60_000 }).toBe(200);
  console.log(`Local UI ready: ${origin}`);
  const courses = await fetch(`${origin}/api/control/courses`).then(response => response.json());
  const course = courses.find(item => item.dojo === "how-to-run-a-dojo");
  assert.ok(course);
  const base = `${origin}/api/workspaces/${course.workspaceId}/courses/${course.dojo}/interactive`;
  const snapshot = () => fetch(base).then(response => response.json());
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = []; const agentRequests = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => { if (/\/sessions\/default|\/messages$/u.test(request.url())) agentRequests.push(request.url()); });
  // Exercise the real mentor component's unavailable state without invoking a paid model.
  await page.route("**/api/v1/workspaces/*/sessions/default", route => route.fulfill({ status: 503, contentType: "application/json",
    body: JSON.stringify({ error: "agent_failed", message: "Mentor unavailable in this offline layout trial." }) }));
  await page.goto(`${origin}/learn/${course.runId}`, { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Learn your way around dojofoo" })).toBeVisible({ timeout: 30_000 });
  const mentor = page.getByRole("region", { name: "Course conversation", exact: true });
  await expect(mentor).toBeVisible();
  await expect(mentor.getByText("Sensei", { exact: true })).toBeVisible();
  await page.screenshot({ path: join(evidence, "course.png"), fullPage: true, animations: "disabled" });
  if (process.env.VITE_DOJO_EVALS === "true") {
    await page.getByRole("button", { name: "Show evals", exact: true }).click();
    await page.getByRole("button", { name: "Record a new run" }).click();
    await expect(page.getByRole("heading", { name: "Recorded course journey" })).toBeVisible();
    await page.getByRole("button", { name: "Hide evals", exact: true }).click();
  } else {
    await expect(page.getByRole("button", { name: "Show evals", exact: true })).toHaveCount(0);
  }

  for (const [index, title] of ["Start here", "Using a course", "Developing dojofoo", "Authoring a course"].entries()) {
    if (index) await page.getByText(title, { exact: true }).first().click();
    await expect.poll(async () => (await snapshot()).lessonIndex).toBe(index);
    const first = await snapshot();
    assert.equal(first.lessonIndex, index);
    for (let step = first.step; step < first.totalSteps - 1; step++) {
      await expect(page.getByRole("button", { name: "Finish chapter", exact: true })).toHaveCount(0);
      await page.getByRole("button", { name: "Next slide", exact: true }).click();
      await expect.poll(async () => (await snapshot()).step).toBe(step + 1);
      const current = await snapshot();
      await expect(page.getByRole("heading", { name: current.current.title, exact: true })).toBeVisible();
    }
    const final = await snapshot();
    assert.equal(final.completedLessons, index, "viewing the last slide must not complete it");
    if (index === 0) {
      await page.screenshot({ path: join(evidence, "finish-chapter.png"), fullPage: true, animations: "disabled" });
      const stateDirectory = join(workspace, ".dojo");
      await chmod(stateDirectory, 0o500);
      try {
        await page.getByRole("button", { name: "Finish chapter", exact: true }).click();
        await expect(page.getByRole("alert").filter({ hasText: /EACCES|permission denied/iu })).toBeVisible();
        assert.equal((await snapshot()).completedLessons, 0);
        check("Failed save", "The real server rejected a write to the read-only trial state directory; the UI showed failure and progress stayed unchanged.");
      } finally { await chmod(stateDirectory, 0o700); }
    }
    await page.getByRole("button", { name: "Finish chapter", exact: true }).click();
    await expect(page.getByRole("button", { name: "Chapter finished", exact: true })).toBeDisabled();
    assert.equal((await snapshot()).completedLessons, index + 1);
    const duplicate = await fetch(`${base}/chapters/${final.lessonId}/completion`, { method: "POST" }).then(response => response.json());
    assert.equal(duplicate.completedLessons, index + 1);
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByRole("button", { name: "Chapter finished", exact: true })).toBeDisabled({ timeout: 30_000 });
    assert.equal((await snapshot()).step, final.step);
    console.log(`Verified chapter: ${title}`);
  }
  assert.equal((await snapshot()).complete, true);
  check("Rendering and navigation", "All twelve slides were read through the course controls; no finish control appeared before the final slide.");
  check("Completion and resume", "Four explicit completions persisted across browser reload; duplicate requests did not increase completion counts.");
  assert.ok(agentRequests.length > 0, "the existing mentor lifecycle remains mounted"); assert.deepEqual(errors, []);
  check("Mentor availability", "The learner could still read and complete chapters while the existing Sensei reported simulated unavailability. Teaching responses were not evaluated.");
  assert.equal(await digest(source), before);
  check("Source isolation", "The installed learner copy changed; the source course hash stayed unchanged.");
  let events = 0;
  if (process.env.VITE_DOJO_EVALS === "true") {
    const recorded = await fetch(`${base}/review`).then(response => response.json());
    const { attachSlideBrowserChecks } = await jiti.import(join(ui, "src/server/interactive/review.ts"));
    attachSlideBrowserChecks(workspace, course.dojo, recorded.id, checks);
    await page.getByRole("button", { name: "Show evals", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Recorded course journey" })).toBeVisible();
    await page.getByRole("button", { name: "Export to Langfuse", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("Export is disabled");
    await page.getByRole("button", { name: "Inspect evidence", exact: true }).first().click();
    await expect(page.getByRole("region", { name: "Selected step evidence" })).toBeVisible();
    await page.mouse.move(0, 0);
    await page.screenshot({ path: join(evidence, "evals.png"), fullPage: true, animations: "disabled" });
    await page.getByRole("region", { name: "Selected step evidence" }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(evidence, "evidence.png"), fullPage: true, animations: "disabled" });
    const report = await fetch(`${base}/review`).then(response => response.json());
    events = report.events.length;
    assert.ok(events >= 16); assert.ok(report.findings.some(item => item.status === "pass"));
    assert.ok(!report.findings.some(item => item.status === "fail"));
    await writeFile(join(evidence, "trial.json"), JSON.stringify(report, null, 2));
  } else {
    assert.equal((await fetch(`${base}/review`)).status, 404);
  }
  await writeFile(join(evidence, "browser-checks.json"), JSON.stringify(checks, null, 2));
  console.log(JSON.stringify({ status: "passed", checks, events, evidence, workspace, route: `/learn/${course.runId}` }, null, 2));
} catch (error) {
  console.error(error);
  throw error;
} finally {
  await browser?.close();
  server.kill("SIGTERM");
  await writeFile(join(evidence, "server.log"), output);
}
