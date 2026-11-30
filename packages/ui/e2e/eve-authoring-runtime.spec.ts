import { expect, test } from "@playwright/test";
import { Client } from "@dojofoo/harness/client";
import { execFileSync, fork } from "node:child_process";
import { once } from "node:events";
import { readFile, readdir, realpath, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

// Opt-in infrastructure test: real Eve + official OpenCode, local model only.
test("the starter tutorial creates an independent draft, trials it and returns after restart", async ({ page, context }) => {
  test.skip(process.env.DOJO_AUTHORING_RUNTIME_E2E !== "1", "Requires local OpenCode and built @dojofoo/harness");
  test.setTimeout(300_000);
  context.setDefaultTimeout(30_000);
  const fixture = fork(fileURLToPath(new URL("../../agents/src/eve/browser.fixture.mjs", import.meta.url)), [], {
    stdio: ["ignore", "pipe", "pipe", "ipc"], execArgv: [],
    env: { ...process.env, DOJO_AUTHORING_REQUEST_LOG: test.info().outputPath("inference-requests.json") },
  });
  let logs = "";
  let fixtureRoot: string | undefined;
  fixture.stdout?.on("data", chunk => { logs += chunk; });
  fixture.stderr?.on("data", chunk => { logs += chunk; });
  const ready = async () => {
    if (fixture.exitCode !== null) throw new Error(`Authoring fixture exited: ${logs}`);
    const [message] = await Promise.race([
      once(fixture, "message", { signal: AbortSignal.timeout(120_000) }),
      once(fixture, "exit").then(() => { throw new Error(`Authoring fixture exited: ${logs}`); }),
    ]);
    expect(message.ready).toBe(true);
    return message as { url: string; course: string; root: string };
  };
  try {
    const { url, course: installedCourse, root } = await ready();
    fixtureRoot = root;
    const installedManifest = await readFile(join(installedCourse, "dojo.yaml"), "utf8");
    const workspaces = await (await page.request.get(`${url}api/control/workspaces`)).json() as Array<{ id: string; path: string }>;
    const learningRoot = await realpath(join(root, "learning"));
    const learning = workspaces.find(workspace => workspace.path === learningRoot);
    expect(learning, "The installed learning workspace must remain available").toBeDefined();
    // Finish the local setup on OpenCode, as onboarding does, so the dashboard opens and new drafts run on the fixture's agent
    const setup = await page.request.post(`${url}api/local/setup`, { headers: { Origin: new URL(url).origin }, data: { agents: ["opencode"], courses: [] } });
    expect(setup.status(), await setup.text()).toBe(200);
    const tutorial = await context.newPage();
    // The starter installs from its course page into the workspace Dojo started in
    await tutorial.goto(`${url}course/create-your-own-dojo`);
    const installation = tutorial.waitForResponse(response => response.request().method() === "POST"
      && new URL(response.url()).pathname === "/api/control/starters/create-your-own-dojo/install");
    await tutorial.getByRole("button", { name: "Install course", exact: true }).click();
    expect((await installation).status()).toBe(201);
    const starter = await (await tutorial.request.get(`${url}api/control/courses/create-your-own-dojo`)).json() as { workspaceId: string; runId: string };
    await expect(tutorial).toHaveURL(new RegExp(`/learn/${starter.runId}$`, "u"));
    const starterWorkspace = workspaces.find(workspace => workspace.id === starter.workspaceId);
    expect(starterWorkspace, "The starter installs into a known workspace").toBeDefined();
    const material = tutorial.getByTestId("interactive-material");
    await expect(material).toContainText("Choose someone you want to help");
    await tutorial.getByRole("button", { name: "Next", exact: true }).click();
    await tutorial.getByRole("button", { name: "Next", exact: true }).click();
    await expect(material).toContainText("Use the Dashboard breadcrumb");
    const tutorialRoot = join(starterWorkspace!.path, "courses/create-your-own-dojo");
    const tutorialFiles = (await readdir(tutorialRoot, { recursive: true, withFileTypes: true }))
      .filter(file => file.isFile()).map(file => join(file.parentPath, file.name));
    const tutorialBefore = await Promise.all(tutorialFiles.map(path => readFile(path, "utf8")));
    // Follow the tutorial in a second tab, keeping it open as a reference.
    await page.goto(tutorial.url());
    await page.getByRole("button", { name: "Dashboard", exact: true }).click();
    const created = page.waitForResponse(response => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/control/authoring");
    await page.getByRole("button", { name: /^New course/ }).click();
    const response = await created;
    expect(response.status()).toBe(201);
    const draft = await response.json() as { path: string; workspaceId: string };
    const course = draft.path;
    expect(course).not.toBe(installedCourse);
    expect(course.startsWith(tutorialRoot)).toBe(false);
    await expect(page.getByRole("radio", { name: /^Beginners/ })).toBeVisible({ timeout: 120_000 });
    // The draft is in the path (/authoring/<id>); its conversation is the newest Kyoshi record, never in the URL (D30)
    const sessionUrl = page.url();
    expect(new URL(sessionUrl).searchParams.has("session")).toBe(false);
    const workspaceId = decodeURIComponent(/^\/authoring\/([^/?#]+)/u.exec(new URL(page.url()).pathname)![1]!);
    expect(workspaceId).toBe(draft.workspaceId);
    const listed = await (await page.request.get(`${url}api/v1/workspaces/${encodeURIComponent(workspaceId)}/sessions?persona=kyoshi`)).json() as { data: Array<{ id: string }> };
    const sessionId = listed.data[0]!.id;
    expect(sessionId).toMatch(/^wrun_/u);
    const sessionApi = `${url}api/v1/workspaces/${encodeURIComponent(workspaceId)}/sessions/${encodeURIComponent(sessionId)}`;
    const snapshot = await page.request.get(sessionApi);
    expect(snapshot.ok()).toBe(true);
    expect((await snapshot.json()).id).toBe(sessionId);
    // The conversation is Eve's own, read through the session's Eve routes
    const eve = () => new Client({ baseUrl: sessionApi }).sessions.attach(sessionId).snapshot();
    expect((await eve()).events.length).toBeGreaterThan(0);
    await page.reload();
    await expect(page.getByRole("radio", { name: /^Beginners/ })).toBeVisible();
    await expect(page.getByText(/Eve stream ended|no saved events/)).toHaveCount(0);
    await expect(page.getByTestId("authoring-chat-composer")).toBeVisible();
    await expect(page.getByRole("link", { name: "Dojo dashboard", exact: true })).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("authoring-pages-layout.png"), animations: "disabled" });

    const queued = ["Keep examples short", "Focus on one example"];

    // Edit through the same Monaco document and save shortcut as an author.
    const edit = async (path: string, source: string) => {
      const tab = page.getByRole("tab").and(page.getByTitle(path, { exact: true }));
      await expect(tab).toHaveAttribute("aria-selected", "true");
      await page.getByRole("textbox", { name: "Code editor", exact: true }).focus();
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.insertText(source);
      await expect(tab).toHaveAccessibleName(/unsaved changes/);
      const saved = page.waitForResponse(response => response.request().method() === "PUT" && response.url().includes("/api/authoring/"));
      await page.keyboard.press("ControlOrMeta+s");
      expect((await saved).ok()).toBe(true);
    };
    await edit("dojo.yaml", "mode: katas\nname: Browser authoring fixture\nversion: 0.0.1\ndescription: Learn pure functions.\nlanguage: typescript\ntest: npx vitest run {template}\nkatas: []\n");
    await page.getByRole("button", { name: "New lesson", exact: true }).click();
    await page.getByRole("button", { name: "SENSEI.md", exact: true }).click();
    await expect(page.getByRole("tab", { name: "SENSEI.md", exact: true })).toBeVisible();
    await edit("src/001-untitled-lesson/SENSEI.md", "# Pure functions\n\nAsk the learner to predict an output before editing.\n");
    expect(await readFile(join(course, "src/001-untitled-lesson/SENSEI.md"), "utf8")).toContain("predict an output");
    await page.getByRole("button", { name: "kata.ts", exact: true }).click();
    await edit('src/001-untitled-lesson/kata.ts', 'export function double(value: number): number { throw new Error("Your turn"); }\n');
    await page.getByRole("button", { name: "kata.test.ts", exact: true }).click();
    await edit('src/001-untitled-lesson/kata.test.ts', 'import { it, expect } from "vitest";\nimport { double } from "@/katas/001-untitled-lesson/kata";\nit("doubles a positive value", () => expect(double(2)).toBe(4));\nit("keeps zero", () => expect(double(0)).toBe(0));\n');
    // Author the next lesson separately so advancement has a real destination.
    await page.getByRole("button", { name: "New lesson", exact: true }).click();
    const second = page.locator(".ui-as-side__branch").filter({ has: page.getByRole("button", { name: "Untitled lesson", exact: true }) }).nth(1);
    await second.getByRole("button", { name: "SENSEI.md", exact: true }).click();
    await edit("src/002-untitled-lesson/SENSEI.md", "# Identity\n\nAsk the learner what should stay unchanged.\n");
    await second.getByRole("button", { name: "kata.ts", exact: true }).click();
    await edit('src/002-untitled-lesson/kata.ts', 'export function identity(value: number): number { throw new Error("Your turn"); }\n');
    await second.getByRole("button", { name: "kata.test.ts", exact: true }).click();
    await edit('src/002-untitled-lesson/kata.test.ts', 'import { it, expect } from "vitest";\nimport { identity } from "@/katas/002-untitled-lesson/kata";\nit("keeps its input", () => expect(identity(3)).toBe(3));\n');
    const selectFirstLesson = async () => {
      const button = page.getByRole("button", { name: "Untitled lesson", exact: true }).first();
      if (await button.getAttribute("aria-expanded") !== "true") await button.click();
      const first = page.locator(".ui-as-side__branch").filter({ has: page.getByRole("button", { name: "Untitled lesson", exact: true }) }).first();
      await expect(button).toHaveAttribute("aria-expanded", "true");
      await first.getByRole("button", { name: "SENSEI.md", exact: true }).click();
    };
    await selectFirstLesson();

    // Disconnect the browser before restarting the actual CLI server.
    await page.goto("about:blank");
    const restarted = ready();
    fixture.send("restart");
    await restarted;
    await page.goto(sessionUrl);
    const answer = page.getByRole("radio", { name: /^Beginners/ });
    await expect(answer).toBeVisible({ timeout: 60_000 });
    // The question survives the restart; a new message would withdraw it, so answer it first
    const composer = page.getByTestId("authoring-chat-composer").getByRole("textbox");
    await expect(answer).toBeEnabled();
    await answer.click();
    await expect(page.getByText("Ready to teach.", { exact: true }).first()).toBeVisible({ timeout: 120_000 });
    for (const message of queued) {
      await composer.fill(message);
      await composer.press("Enter");
      await expect(page.getByText(message, { exact: true })).toBeVisible();
    }
    // Shown means sent; verify Eve took each one into the saved transcript before recovery
    // A note sent while the first runs steers that turn, so one delivery can carry both
    await expect.poll(async () => (await eve()).events.flatMap(event => event.type === "delivery.consumed"
      ? event.data.parts.flatMap(part => part.kind === "text" ? [part.text] : []) : [])
      .filter(text => queued.includes(text)), { timeout: 120_000 }).toEqual(queued);
    await expect(answer).toHaveAttribute("aria-checked", "true");
    await expect(page).toHaveURL(sessionUrl);
    await page.reload();
    await expect(page.getByText("Ready to teach.", { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/Eve stream ended|no saved events/)).toHaveCount(0);
    await expect(page).toHaveURL(sessionUrl);
    await selectFirstLesson();
    await composer.fill("Continue authoring");
    await composer.press("Enter");
    await expect.poll(async () => JSON.stringify((await eve()).events)).toContain("Continue authoring");
    const opened = context.waitForEvent("page");
    const launched = page.waitForResponse(response => response.request().method() === "POST"
      && new URL(response.url()).pathname.endsWith("/lessons/001-untitled-lesson/trials"));
    await page.getByRole("button", { name: "Trial", exact: true }).click();
    const trialScope = await (await launched).json();
    const trial = await opened;
    await expect(trial).toHaveURL(new RegExp(`/learn/${trialScope.runId}/001-untitled-lesson$`, "u"));
    const message = trial.getByTestId("authoring-chat-composer").getByRole("textbox");
    await expect(message).toBeEnabled({ timeout: 60_000 });
    await expect(trial.getByText("Ready to teach.", { exact: true })).toBeVisible({ timeout: 120_000 });
    const api = `/api/workspaces/${trialScope.workspaceId}/courses/${trialScope.courseId}/lessons/${trialScope.lessonId}`;
    await trial.getByRole("button", { name: "Check", exact: true }).click();
    await expect.poll(async () => (await (await trial.request.get(new URL(api, url).href)).json()).result,
      { timeout: 120_000 }).toMatchObject({ total: 2, failed: 2 });
    await trial.getByRole("tab", { name: "kata.ts", exact: true }).click();
    await trial.getByRole("textbox", { name: "Code editor" }).focus();
    await trial.keyboard.press("ControlOrMeta+a");
    await trial.keyboard.insertText("export function double(value: number): number { return value * 2; }\n");
    await trial.getByRole("button", { name: "Check", exact: true }).click();
    await expect.poll(async () => (await (await trial.request.get(new URL(api, url).href)).json()).result,
      { timeout: 120_000 }).toMatchObject({ total: 2, passed: 2, complete: true });
    expect(await readFile(join(course, "src/001-untitled-lesson/kata.ts"), "utf8")).toContain('throw new Error("Your turn")');
    for (const [index, choice] of ["Review", "Move on"].entries()) {
      await message.fill("Complete this fixture lesson");
      const submitted = trial.waitForRequest(request => request.method() === "POST"
        && (request.postData() ?? "").includes("Complete this fixture lesson"));
      await trial.getByRole("button", { name: "Send", exact: true }).click({ timeout: 30_000 });
      await submitted;
      // Answered forms remain in history, with their other choices disabled.
      // Wait for the new form before selecting its choice, not the old row.
      await expect(trial.getByRole("heading", { name: "What would you like to do next?", exact: true })).toHaveCount(index + 1);
      const option = trial.getByRole("radio", { name: choice, exact: true }).last();
      await expect(option).toBeEnabled();
      await option.click({ timeout: 30_000 });
      if (choice === "Review") {
        await expect(trial.getByText("Ready to teach.", { exact: true }).last()).toBeVisible();
      }
    }
    await expect(trial.getByRole("heading", { level: 2, name: /002 Untitled Lesson/ })).toBeVisible();
    await expect(trial.getByText("Ready to teach.", { exact: true })).toBeVisible();
    await expect(trial).toHaveURL(new RegExp(`/learn/${trialScope.runId}/002-untitled-lesson$`, "u"));
    const learnerUrl = trial.url();
    const nextApi = api.replace("001-untitled-lesson", "002-untitled-lesson");
    const beforeRestart = await (await trial.request.get(new URL(nextApi, url).href)).json();
    expect(beforeRestart.sessionId).toBeTruthy();
    await page.goto("about:blank");
    await trial.goto("about:blank");
    const resumed = ready();
    fixture.send("restart");
    await resumed;
    await trial.goto(learnerUrl);
    await expect(trial.getByRole("heading", { level: 2, name: /002 Untitled Lesson/ })).toBeVisible();
    await expect(trial.getByText("Ready to teach.", { exact: true })).toBeVisible();
    const afterRestart = await (await trial.request.get(new URL(nextApi, url).href)).json();
    expect(afterRestart.sessionId).toBe(beforeRestart.sessionId);
    expect(afterRestart.code).toContain('throw new Error("Your turn")');
    await page.goto(sessionUrl);
    await expect(page.getByTestId("authoring-chat-composer").getByRole("textbox")).toBeEnabled();
    expect(new URL(page.url()).pathname).toBe(`/authoring/${draft.workspaceId}`);
    expect((await (await page.request.get(`${url}api/v1/workspaces/${encodeURIComponent(workspaceId)}/sessions?persona=kyoshi`)).json()).data[0].id).toBe(sessionId);
    expect(await readFile(join(course, "src/001-untitled-lesson/kata.ts"), "utf8")).toContain('throw new Error("Your turn")');
    await expect(material).toContainText("Use the Dashboard breadcrumb");
    expect(await Promise.all(tutorialFiles.map(path => readFile(path, "utf8")))).toEqual(tutorialBefore);
    expect(await readFile(join(installedCourse, "dojo.yaml"), "utf8")).toBe(installedManifest);
  } finally {
    if (fixture.exitCode === null && fixture.signalCode === null) {
      const exited = once(fixture, "exit");
      fixture.kill("SIGTERM");
      await exited;
    }
    await writeFile(test.info().outputPath("runtime.log"), logs);
    await test.info().attach("runtime-log", { body: logs, contentType: "text/plain" });
    expect.soft(logs, "Production API schemas must compile with their compatible validator").not.toContain("[exact-mirror]");
    expect.soft(logs, "The shipped Kyoshi instructions must reach the native harness").toContain('"shippedInstructionsLoaded":true');
    expect.soft(logs, "The shipped question tool must execute").toContain('"questionToolUsed":true');
    if (fixtureRoot) {
      const surviving = execFileSync("ps", ["-axo", "pid=,args="], { encoding: "utf8" })
        .split("\n").filter(line => line.includes(fixtureRoot!));
      expect.soft(surviving, "Native fixture processes must stop with their server").toEqual([]);
      for (const line of surviving) {
        const pid = Number(line.trim().split(/\s+/)[0]);
        if (!Number.isSafeInteger(pid) || pid <= 1) throw new Error("Invalid fixture process identity");
        try { process.kill(pid, "SIGTERM"); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error; }
      }
    }
  }
});
