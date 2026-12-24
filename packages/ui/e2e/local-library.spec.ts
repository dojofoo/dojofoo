import { expect, test } from "./agent-chat.fixture";
import { agentDefinitions } from "@dojofoo/config/agents";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { observeLocalContext } from "@dojofoo/config/local-state";

/** Stops the built CLI's UI server and removes the scratch folder. An afterEach hook, so a test timeout can't orphan the server. */
let teardown: (() => Promise<void>) | undefined;
test.afterEach(async ({ page }) => {
  await page.goto("about:blank").catch(() => {});
  await teardown?.();
  teardown = undefined;
});

test("the UIX library separates installed sessions from course previews and preserves sidebar navigation", async ({ page, mountAgentChat }, info) => {
  test.setTimeout(120_000);
  const scratch = await mkdtemp(join(tmpdir(), "dojo-library-browser-"));
  const home = join(scratch, "state");
  const cli = fileURLToPath(new URL("../../cli/dist/index.js", import.meta.url));
  // The agent-chat fixture's Eve dev server sets its workflow transport in this process; a host the CLI starts must not inherit it
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(EVE_|WORKFLOW_)/u.test(key) && key !== "PORT"));
  const environment = { ...inherited, DOJOFOO_HOME: home, DO_NOT_TRACK: "1" };
  const workspaces = [join(scratch, "alpha"), join(scratch, "beta")];
  let server: ReturnType<typeof spawn> | undefined;
  let output = "";
  let releaseSetup = () => {};
  let releaseRefresh = () => {};
  teardown = async () => {
    releaseSetup();
    releaseRefresh();
    if (server?.pid && server.exitCode === null && server.signalCode === null) {
      // The CLI waits for the UI, which stops its persona hosts; Eve kills a host that has not exited after 20 s
      const group = process.platform === "win32" ? server.pid : -server.pid;
      const exited = once(server, "exit", { signal: AbortSignal.timeout(30_000) });
      process.kill(group, "SIGTERM");
      await exited.catch(() => { try { process.kill(group, "SIGKILL"); } catch { /* already gone */ } });
    }
    await rm(scratch, { recursive: true, force: true });
  };
  try {
    for (const [name, language, file] of [["library-course", "JavaScript", "kata.cjs"], ["python-course", "Python", "kata.py"]]) {
      const source = join(scratch, "sources", name);
      await mkdir(join(source, "lessons"), { recursive: true });
      await writeFile(join(source, "dojo.yaml"), `mode: katas\nname: ${name}\nversion: 0.0.1\ndescription: A local library fixture.\nlanguage: ${language}\ntest: echo ok\nkatas:\n  - name: first\n    template: lessons/${file}\n`);
      await writeFile(join(source, "lessons", file), language === "Python" ? "answer = 0\n" : "module.exports = 0;\n");
      await writeFile(join(source, "lessons", "SENSEI.md"), "# First lesson\n\nPractice editing the solution and checking your work.\n");
      for (const workspace of name === "library-course" ? workspaces.slice(0, 1) : workspaces.slice(1)) {
        await mkdir(workspace, { recursive: true });
        execFileSync(process.execPath, [cli, "add", source], { cwd: workspace, env: environment, stdio: "pipe" });
        observeLocalContext(workspace, { stateHome: home });
      }
    }
    const port = await availablePort();
    const origin = `http://127.0.0.1:${port}`;
    server = spawn(process.execPath, [cli, "ui", "--no-open", "--no-portless", "--port", String(port)], {
      cwd: workspaces[0], detached: process.platform !== "win32", stdio: ["ignore", "pipe", "pipe"],
      env: { ...environment, DOJO_PROJECT_ROOT: workspaces[0], HOST: "127.0.0.1", CI: "", TEST: "" },
    });
    server.stdout?.on("data", chunk => { output += chunk; });
    server.stderr?.on("data", chunk => { output += chunk; });
    await expect.poll(async () => {
      if (server?.exitCode !== null) throw new Error(output);
      try { return (await fetch(`${origin}/api/control/courses`)).status; } catch { return 0; }
    }, { message: "The isolated built CLI must serve real control data", timeout: 30_000 }).toBe(200);
    const courses = await page.request.get(`${origin}/api/control/courses`).then(response => response.json()) as Array<{ workspaceId: string; dojo: string; runId: string; workspaceName: string }>;
    expect(courses).toHaveLength(2);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    let piInstalled = false;
    let inventoryAvailable = false;
    const setupReady = new Promise<void>(resolve => { releaseSetup = resolve; });
    let refreshReady = Promise.resolve();
    let failFirstSetup = true;
    await page.route("**/api/local/setup", async route => {
      await setupReady;
      await refreshReady;
      if (failFirstSetup && route.request().method() === "GET") {
        failFirstSetup = false;
        await route.fulfill({ status: 503, json: { error: "Local server restarting" } });
      } else await route.continue();
    });
    await page.route("**/api/local/agents", route => route.fulfill({ json: agentDefinitions.filter(agent => inventoryAvailable && ["claude", "pi", "codex", "cursor", "grok"].includes(agent.id) && (agent.id !== "pi" || piInstalled))
      .map(agent => ({ ...agent, found: true, executable: `/mock/${agent.command}` })) }));
    await page.goto(origin);
    const loading = page.getByRole("status", { name: "Starting Dojo", exact: true });
    await expect(loading).toBeVisible();
    const logo = await loading.getByRole("img", { name: "Dojo.foo", exact: true }).boundingBox();
    const screen = page.viewportSize()!;
    expect(Math.abs(logo!.x + logo!.width / 2 - screen.width / 2)).toBeLessThan(2);
    expect(Math.abs(logo!.y + logo!.height / 2 - screen.height / 2)).toBeLessThan(2);
    releaseSetup();
    await expect(page.getByRole("alert", { name: "Unable to start Dojo", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Try again", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Welcome to Dojo, Anonymous" })).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "No coding agents found. Install an agent to continue; it will appear here automatically." })).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeDisabled();
    await expect(page.getByRole("heading", { name: "How to install an agent" })).toHaveCount(0);
    inventoryAvailable = true;
    const agentChoices = page.getByRole("group", { name: "Agents", exact: true });
    await expect(agentChoices.getByRole("checkbox", { name: /^Claude Code/ })).toBeVisible();
    // Found, but Dojo doesn't teach through it yet: shown, and it can't be ticked
    const cursor = agentChoices.getByRole("checkbox", { name: /^Cursor/ });
    await expect(cursor).toHaveAttribute("aria-disabled", "true");
    await expect(cursor).toHaveAccessibleDescription("Not supported");
    await expect(cursor).not.toContainText("via ACP");
    await expect(agentChoices.getByRole("checkbox", { name: "Grok Build" })).toHaveAccessibleDescription("via ACP");
    await cursor.click({ force: true });
    await expect(cursor).not.toBeChecked();
    await expect(agentChoices.getByRole("checkbox", { name: /^Pi/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Rescan", exact: true })).toHaveCount(0);
    piInstalled = true;
    await expect(agentChoices.getByRole("checkbox", { name: /^Pi/ })).toBeVisible();
    await expect(page.getByText("For lessons in this dashboard", { exact: false })).toHaveCount(0);
    await expect(page.getByRole("note").filter({ hasText: "Choose one or more agents found on this machine." })).toBeVisible();
    await expect(agentChoices.getByText("Installed", { exact: true })).toHaveCount(0);
    await expect(agentChoices.getByText(/Lessons|Authoring|Terminal/)).toHaveCount(0);
    for (const name of [/^Claude Code/, /^Pi/, /^Codex/]) {
      await agentChoices.getByRole("checkbox", { name }).setChecked(true);
      await expect(agentChoices.getByRole("checkbox", { name })).toBeChecked();
    }
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Pick your first courses" })).toBeVisible();
    for (const title of [/Create your own dojo/, /How to use dojofoo/]) {
      const choice = page.getByRole("checkbox", { name: title });
      if (!await choice.isChecked()) await page.getByRole("group", { name: "Courses to install", exact: true }).getByText(title).first().click();
      await expect(choice).toBeChecked();
    }
    await page.getByRole("button", { name: "Back", exact: true }).click();
    for (const name of [/^Claude Code/, /^Pi/, /^Codex/]) {
      await expect(agentChoices.getByRole("checkbox", { name })).toBeChecked();
    }
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByRole("button", { name: "Continue anonymously" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Skip for now" })).toHaveCount(0);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByRole("radio", { name: "Default", exact: true })).toBeChecked();
    await expect(page.getByRole("radio", { name: /^Auto/ })).toBeChecked();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    const setupResponse = page.waitForResponse(response => response.url().endsWith("/api/local/setup") && response.request().method() === "POST");
    await page.getByRole("button", { name: "Start", exact: true }).click();
    const setup = await setupResponse;
    expect(await setup.json()).toMatchObject({ completed: true, workspace: workspaces[0], agents: ["claude", "pi", "codex"] });
    expect(setup.status()).toBe(200);
    await expect(page.getByRole("heading", { name: "Your courses", exact: true })).toBeVisible();
    const installed = await page.request.get(`${origin}/api/control/starters`).then(response => response.json());
    expect(installed).toEqual(expect.arrayContaining(["create-your-own-dojo", "how-to-use-dojofoo"].map(courseId => expect.objectContaining({ courseId, workspaceId: courses.find(course => course.workspaceName === "alpha")!.workspaceId }))));
    // This journey exercises the real course renderer. The agent-chat fixture's
    // empty preview response is only appropriate for its isolated chat mounts.
    await page.route(`${origin}/api/teaching/preview`, route => route.continue());
    await page.getByRole("link", { name: /^How to use dojofoo, / }).click();
    const learning = await page.request.get(`${origin}/api/control/courses/how-to-use-dojofoo`).then(response => response.json());
    const sessionUrl = `${origin}/learn/${learning.runId}`;
    await expect(page).toHaveURL(sessionUrl);
    await expect(page.getByRole("heading", { name: "How to use dojofoo", exact: true })).toBeVisible();
    await page.getByRole("navigation", { name: "Main menu", exact: true }).getByRole("button", { name: "Course structure", exact: true }).click();
    await expect(page.getByRole("heading", { name: "A course has a destination", exact: true })).toBeVisible();
    const historyBeforeSlide = await page.evaluate(() => history.length);
    await page.getByRole("button", { name: "Next slide", exact: true }).click();
    await expect(page.getByRole("heading", { name: "A lesson develops one part of that topic", exact: true })).toBeVisible();
    expect(await page.evaluate(() => history.length)).toBe(historyBeforeSlide);
    await page.reload();
    await expect(page.getByRole("heading", { name: "A lesson develops one part of that topic", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Next slide", exact: true }).click();
    await page.getByRole("button", { name: "Finish lesson", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Material, work, and mentor", exact: true })).toBeVisible();
    await page.screenshot({ path: info.outputPath("course-completion-slide.png"), animations: "disabled" });
    await page.getByRole("navigation", { name: "Breadcrumb", exact: true }).getByRole("button", { name: "Dashboard", exact: true }).click();
    await page.unroute(`${origin}/api/teaching/preview`);
    await expect(page.getByRole("heading", { name: "Your courses", exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Explore", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Find your next course", exact: true })).toBeVisible();
    refreshReady = new Promise<void>(resolve => { releaseRefresh = resolve; });
    await page.getByRole("link", { name: "Courses", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Your courses", exact: true })).toBeVisible();
    await expect(page.getByRole("status", { name: "Starting Dojo", exact: true })).toHaveCount(0);
    releaseRefresh();
    await page.reload();
    await expect(page.getByRole("heading", { name: "Your courses", exact: true })).toBeVisible();
    const studying = page.getByRole("region", { name: "Studying", exact: true });
    await expect(studying.getByRole("link")).toHaveCount(4);
    await expect(page.getByText("Alex Morgan", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: /^Language:/ }).click();
    await page.getByRole("menuitemradio", { name: "Python", exact: true }).click();
    const python = courses.find(course => course.workspaceName === "beta")!;
    await expect(studying.getByRole("link")).toHaveCount(1);
    await expect(studying.getByRole("link")).toHaveAttribute("href", `/learn/${python.runId}`);
    await page.getByRole("button", { name: /^Language:/ }).click();
    await page.getByRole("menuitemradio", { name: "All languages", exact: true }).click();
    await page.getByRole("button", { name: /^Search$/, exact: true }).click();
    const palette = page.getByRole("dialog", { name: "Search your courses", exact: true });
    await expect(palette).toBeVisible();
    await palette.getByRole("combobox").fill("library");
    await palette.getByRole("option", { name: /library course/i }).click();
    await expect(page).toHaveURL(`${origin}/learn/${courses.find(course => course.dojo === "library-course")!.runId}`);
    await expect(page.getByRole("dialog", { name: /Continue library course/i })).toHaveCount(0);
    await page.goto(origin);
    await expect(page.getByRole("heading", { name: "Your courses", exact: true })).toBeVisible();
    await page.screenshot({ path: info.outputPath("library-desktop.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole("button", { name: "Open sidebar", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Explore", exact: true })).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.getByRole("heading", { name: "Your courses" })).toBeInViewport();
    await page.screenshot({ path: info.outputPath("library-mobile.png") });
    for (const workspace of workspaces) {
      const course = courses.find(item => item.workspaceName === workspace.split("/").at(-1))!;
      execFileSync(process.execPath, [cli, "remove", course.dojo], { cwd: workspace, env: environment, stdio: "pipe" });
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    const remaining = await page.request.get(`${origin}/api/control/courses`).then(response => response.json());
    for (const course of remaining) execFileSync(process.execPath, [cli, "remove", course.dojo], { cwd: workspaces[0], env: environment, stdio: "pipe" });
    await page.reload();
    await expect(page.getByText("No courses yet", { exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Studying", exact: true }).getByRole("link")).toHaveCount(0);
    await page.getByRole("button", { name: "Explore courses", exact: true }).click();
    await page.getByRole("button", { name: "Details Create your own dojo", exact: true }).click();
    await expect(page).toHaveURL(`${origin}/course/create-your-own-dojo`);
    await expect(page.getByRole("heading", { name: "Create your own dojo", exact: true })).toBeVisible();
    await expect(page.getByTestId("interactive-material")).toHaveCount(0);
    expect(await page.request.get(`${origin}/api/control/courses`).then(response => response.json())).toEqual([]);
    await page.screenshot({ path: info.outputPath("uninstalled-course-preview.png") });
    await page.getByRole("link", { name: "Courses", exact: true }).click();
    await expect(page.getByText("No courses yet", { exact: true })).toBeVisible();
    await page.goto(`${origin}/course/create-your-own-dojo`);
    const installation = page.waitForResponse(response => response.url().endsWith("/api/control/starters/create-your-own-dojo/install") && response.request().method() === "POST");
    await page.getByRole("button", { name: "Install course", exact: true }).click();
    expect((await installation).status()).toBe(201);
    const created = await page.request.get(`${origin}/api/control/courses/create-your-own-dojo`).then(response => response.json());
    await expect(page).toHaveURL(`${origin}/learn/${created.runId}`);
    await expect(page.getByTestId("interactive-material")).toBeVisible();
    await page.goto(`${origin}/course/create-your-own-dojo`);
    await expect(page).toHaveURL(`${origin}/learn/${created.runId}`);
    await page.reload();
    await expect(page.getByTestId("interactive-material")).toBeVisible();
    await expect(page.getByRole("group", { name: "Dashboard", exact: true })).toHaveCount(0);
    await page.getByRole("navigation", { name: "Breadcrumb", exact: true }).getByRole("button", { name: "Dashboard", exact: true }).click();
    await expect(page.getByRole("link", { name: /^Create your own dojo, / })).toBeVisible();
    const sessions = await page.request.get(`${origin}/api/control/sessions`).then(response => response.json()) as Array<{ ownership: string }>;
    // CLI commands may observe the calling agent's external session. Browsing
    // must never start or adopt a managed/owned teaching conversation.
    expect(sessions.filter(session => session.ownership !== "external")).toEqual([]);
    const draftResponse = await page.request.post(`${origin}/api/control/authoring`, { data: { name: "Collapse test" } });
    expect(draftResponse.status()).toBe(201);
    const draft = await draftResponse.json();
    await mountAgentChat(page, { root: draft.path, workspaceId: draft.workspaceId, files: false });
    await page.goto(`${origin}/authoring/${draft.workspaceId}?session=saved`);
    const authoringTree = page.getByRole("tree", { name: "Course files and chapters", exact: true });
    await expect(authoringTree).toBeVisible();
    await page.getByRole("button", { name: "Collapse sidebar", exact: true }).click();
    await expect(authoringTree).toBeHidden();
    await expect(page.getByLabel("Course card preview", { exact: true })).toBeHidden();
    await expect(page.getByRole("button", { name: "Evals", exact: true })).toHaveCount(process.env.VITE_DOJO_EVALS === "true" ? 1 : 0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.reload();
    await expect(page.getByRole("button", { name: "Expand sidebar", exact: true })).toBeVisible();
    await expect(authoringTree).toBeHidden();
    await page.getByRole("button", { name: "Expand sidebar", exact: true }).click();
    await expect(authoringTree.getByRole("treeitem", { name: "Default", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Dashboard", exact: true }).click();
    await page.getByRole("button", { name: "Actions for Collapse test", exact: true }).click();
    await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
    await expect(page.getByRole("button", { name: "Actions for Collapse test", exact: true })).toHaveCount(0);
    expect(errors).toEqual([]);
  } catch (error) {
    await page.screenshot({ path: info.outputPath("library-failure.png") });
    throw error;
  }
});

async function availablePort() {
  const socket = createServer();
  socket.listen(0, "127.0.0.1");
  await once(socket, "listening");
  const address = socket.address();
  if (!address || typeof address === "string") throw new Error("No local test port available");
  await new Promise<void>((resolve, reject) => socket.close(error => error ? reject(error) : resolve()));
  return address.port;
}
