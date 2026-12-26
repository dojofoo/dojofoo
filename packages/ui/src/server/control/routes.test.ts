import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  listSessions,
  listWorkspaces,
  listDojoRuns,
  observeCourseRun,
  observeLocalContext,
  observeWorkspacePath,
  recordDojoLifecycle,
} from "@dojofoo/config/local-state";
import { buildControlRoutes } from "./routes";
import * as scaffold from "@dojofoo/agents/scaffold";
import { app as uiServer } from "../app";

const temporaryPaths: string[] = [];

afterEach(() => {
  vi.unstubAllEnvs();
  for (const path of temporaryPaths.splice(0)) {
    rmSync(path, { recursive: true, force: true });
  }
});

function fixture(prefix = "dojofoo-control-workspace-") {
  const root = mkdtempSync(join(tmpdir(), prefix));
  const stateHome = mkdtempSync(join(tmpdir(), "dojofoo-control-home-"));
  temporaryPaths.push(root, stateHome);
  writeFileSync(resolve(root, ".dojorc"), JSON.stringify({
    currentDojo: "starter",
    currentKata: "001-first",
    editor: null,
    progress: { starter: { completed: [], lastActive: "001-first" } },
  }));
  mkdirSync(resolve(root, ".dojos", "starter"), { recursive: true });
  writeFileSync(resolve(root, ".dojos", "starter", "dojo.yaml"), [
    "name: '@test/starter'",
    "version: 1.0.0",
    "description: A kata course.",
    "test: echo ok",
    "katas:",
    "  - name: 001-first",
    "    template: katas/001-first/solution.ts",
  ].join("\n"));
  return { root, stateHome };
}

describe("local control-plane API", () => {
  it("removes a study's installation, progress and runs without deleting its workspace", async () => {
    const { root, stateHome } = fixture();
    const workspaceId = observeWorkspacePath(root, { stateHome });
    const uninstall = vi.fn(async () => { rmSync(resolve(root, ".dojos/starter"), { recursive: true }); });
    const app = buildControlRoutes({ stateHome, uninstallCourse: uninstall });
    await app.request("/courses");
    expect((await app.request("/courses/starter", { method: "DELETE", headers: { Origin: "https://foreign.invalid" } })).status).toBe(403);
    expect(uninstall).not.toHaveBeenCalled();
    expect((await app.request("/courses/starter", { method: "DELETE" })).status).toBe(204);
    expect(uninstall).toHaveBeenCalledWith(root, "starter");
    expect(listWorkspaces({ stateHome }).some(workspace => workspace.id === workspaceId)).toBe(true);
    expect(listDojoRuns({ stateHome })).toEqual([]);
    expect(JSON.parse(readFileSync(resolve(root, ".dojorc"), "utf8")).progress.starter).toBeUndefined();
    expect(await (await app.request("/courses")).json()).toEqual([]);
  });

  it("opens each manual trial by run without shadowing the learner installation", async () => {
    const { root, stateHome } = fixture();
    const workspaceId = observeWorkspacePath(root, { stateHome });
    const app = buildControlRoutes({ stateHome });
    for (let i = 0; i < 2; i++) {
      const trial = fixture("dojofoo-trial-");
      const run = observeLocalContext(trial.root, { stateHome, kind: "learner" })!;
      const response = await app.request("/learning-sessions/" + run.dojoRunId);
      expect(await response.json()).toMatchObject({ workspaceId: run.workspaceId, runId: run.dojoRunId });
    }
    expect(await (await app.request("/courses")).json()).toMatchObject([{ workspaceId }]);
    expect(await (await app.request("/courses/starter")).json()).toMatchObject({ workspaceId });
  });

  it("an evaluation trial of an installed course does not make the dashboard refuse", async () => {
    const learner = fixture();
    const trial = fixture();
    const learnerId = observeWorkspacePath(learner.root, { stateHome: learner.stateHome });
    observeLocalContext(trial.root, { stateHome: learner.stateHome, kind: "evaluation-trial" });
    const app = buildControlRoutes({ stateHome: learner.stateHome });
    const response = await app.request("/courses");
    expect(response.status).toBe(200);
    expect((await response.json()).map((course: { workspaceId: string }) => course.workspaceId)).toEqual([learnerId]);
  });

  it("deletes only the selected managed authoring draft and its registration", async () => {
    const { root, stateHome } = fixture();
    const app = buildControlRoutes({ stateHome });
    const create = () => app.request("/authoring", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "New course" }) });
    const first = await (await create()).json();
    const second = await (await create()).json();
    expect(first.workspaceId).not.toBe(second.workspaceId);
    expect((await app.request(`/authoring/${first.workspaceId}`, { method: "DELETE" })).status).toBe(204);
    expect(existsSync(first.path)).toBe(false);
    expect(existsSync(second.path)).toBe(true);
    expect(listWorkspaces({ stateHome }).map(workspace => workspace.id)).toEqual([second.workspaceId]);
    expect(existsSync(root)).toBe(true);
    expect((await app.request(`/authoring/${second.workspaceId}`, { method: "DELETE", headers: { Origin: "https://foreign.invalid" } })).status).toBe(403);
  });

  it("resolves a course from its installation and ignores workspace or title query overrides", async () => {
    const { root, stateHome } = fixture();
    const workspaceId = observeWorkspacePath(root, { stateHome });
    const response = await buildControlRoutes({ stateHome }).request("/courses/starter?workspace=other&course=other&title=Wrong");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ id: "starter", workspaceId, title: "Starter" });
  });
  it("resolves a stable learning session without creating an agent conversation and rejects removed courses", async () => {
    const { root, stateHome } = fixture();
    observeWorkspacePath(root, { stateHome });
    const app = buildControlRoutes({ stateHome });
    const first = await (await app.request("/courses/starter")).json();
    expect(first.runId).toEqual(expect.any(String));
    const session = await (await app.request(`/learning-sessions/${first.runId}`)).json();
    expect(session).toMatchObject({ id: "starter", runId: first.runId, workspaceId: first.workspaceId });
    expect(await (await app.request("/courses/starter")).json()).toMatchObject({ runId: first.runId });
    expect(listSessions({ stateHome })).toEqual([]);
    rmSync(resolve(root, ".dojos/starter"), { recursive: true });
    expect((await app.request(`/learning-sessions/${first.runId}`)).status).toBe(404);
  });
  it("a learning session resolves its course in its own workspace when the course id is installed twice", async () => {
    const first = fixture();
    const second = fixture();
    const stateHome = first.stateHome;
    const firstId = observeWorkspacePath(first.root, { stateHome });
    const secondId = observeWorkspacePath(second.root, { stateHome });
    const app = buildControlRoutes({ stateHome });
    expect((await app.request("/courses/starter")).status).toBe(404);
    for (const [root, workspaceId] of [[first.root, firstId], [second.root, secondId]] as const) {
      const { runId } = observeCourseRun(root, "starter", { stateHome });
      const response = await app.request(`/learning-sessions/${runId}`);
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ id: "starter", runId, workspaceId });
    }
  });
  it("lists every installed course in a workspace after another course becomes active", async () => {
    const { root, stateHome } = fixture();
    const workspaceId = observeWorkspacePath(root, { stateHome });
    mkdirSync(resolve(root, ".dojos", "second"), { recursive: true });
    writeFileSync(resolve(root, ".dojos", "second", "dojo.yaml"),
      readFileSync(resolve(root, ".dojos", "starter", "dojo.yaml"), "utf8").replace("@test/starter", "second"));
    const response = await buildControlRoutes({ stateHome }).request("/courses");
    expect(await response.json()).toEqual(expect.arrayContaining([
      expect.objectContaining({ workspaceId, dojo: "starter" }),
      expect.objectContaining({ workspaceId, dojo: "second" }),
    ]));
  });

  it.each(["create-your-own-dojo", "how-to-use-dojofoo"])("installs %s only in the CLI launch workspace", async courseId => {
    const { root, stateHome } = fixture();
    const workspaceId = observeWorkspacePath(root, { stateHome });
    vi.stubEnv("DOJO_PROJECT_ROOT", root);
    const installStarter = vi.fn(async (_root: string, _id: string) => {});
    const routes = buildControlRoutes({ stateHome, installStarter });
    const install = (id: string, workspace?: string) => routes.request(`/starters/${id}/install`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(workspace ? { workspaceId: workspace } : {}),
    });
    expect((await install(courseId, "unknown-workspace")).status).toBe(422);
    expect((await install("unknown-course")).status).toBe(404);
    expect(installStarter).not.toHaveBeenCalled();
    const response = await install(courseId);
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ workspaceId, courseId });
    expect(installStarter).toHaveBeenCalledExactlyOnceWith(root, courseId);
    installStarter.mockRejectedValueOnce(new Error("Course already installed; existing edits preserved."));
    const duplicate = await install(courseId);
    expect(duplicate.status).toBe(500);
    expect(await duplicate.json()).toEqual({ error: "Course already installed; existing edits preserved." });
    expect((await routes.request(`/starters/${courseId}/install`, { method: "POST", headers: { Origin: "https://other.invalid" }, body: JSON.stringify({ workspaceId }) })).status).toBe(403);
    expect(installStarter).toHaveBeenCalledTimes(2);
  });

  it("cleans only its new directory when scaffolding fails and leaves no registered draft", async () => {
    const { root, stateHome } = fixture();
    const original = readFileSync(resolve(root, ".dojorc"), "utf8");
    const fail = vi.spyOn(scaffold, "scaffoldAuthoringWorkspace").mockImplementationOnce(({ root }) => {
      writeFileSync(resolve(root, "partial.txt"), "Partial scaffold");
      throw new Error("Scaffold unavailable");
    });
    try {
      const routes = buildControlRoutes({ stateHome });
      const response = await routes.request("/authoring", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Draft" }) });
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: "Scaffold unavailable" });
      expect(readdirSync(resolve(stateHome, "drafts"))).toEqual([]);
      expect(await (await routes.request("/authoring")).json()).toEqual([]);
      expect(readFileSync(resolve(root, ".dojorc"), "utf8")).toBe(original);
    } finally { fail.mockRestore(); }
  });

  it("creates independently registered kata drafts without changing an installation or starting an agent", async () => {
    const { root, stateHome } = fixture();
    const original = readFileSync(resolve(root, ".dojorc"), "utf8");
    const routes = buildControlRoutes({ stateHome, now: 200 });
    const create = () => routes.request("/authoring", { method: "POST", headers: { "content-type": "application/json", origin: "http://localhost" }, body: JSON.stringify({ name: "My first course" }) });
    const firstResponse = await create();
    expect(firstResponse.status).toBe(201);
    const first = await firstResponse.json();
    const second = await (await create()).json();
    expect(first.workspaceId).not.toBe(second.workspaceId);
    expect(first.path).not.toBe(second.path);
    expect(first.path.startsWith(resolve(stateHome, "drafts") + "/")).toBe(true);
    expect(readFileSync(resolve(first.path, "dojo.yaml"), "utf8")).toContain("name: My first course");
    expect(existsSync(resolve(first.path, "DOJO.md"))).toBe(true);
    expect(existsSync(resolve(first.path, "mise.toml"))).toBe(true);
    expect(existsSync(resolve(first.path, ".dojo/config.yaml"))).toBe(true);
    const restarted = buildControlRoutes({ stateHome, now: 300 });
    expect(await (await restarted.request("/authoring")).json()).toEqual(expect.arrayContaining([
      expect.objectContaining({ workspaceId: first.workspaceId, path: first.path, name: "My first course", sessionId: null }),
      expect.objectContaining({ workspaceId: second.workspaceId }),
    ]));
    // The authoring page opens the new draft by its id
    vi.stubEnv("DOJOFOO_HOME", stateHome);
    expect(await (await uiServer.request(`/api/authoring/draft?workspace=${first.workspaceId}`)).json()).toMatchObject({ root: first.path });
    expect(listWorkspaces({ stateHome }).filter(workspace => [first.workspaceId, second.workspaceId].includes(workspace.id)).map(workspace => workspace.kind))
      .toEqual(["draft", "draft"]);
    expect(await (await restarted.request("/courses")).json()).toEqual([]);
    expect(listSessions({ stateHome })).toEqual([]);
    expect(readFileSync(resolve(root, ".dojorc"), "utf8")).toBe(original);
  });

  it("rejects malformed, unsupported and foreign-origin draft requests before creating files", async () => {
    const { stateHome } = fixture();
    const routes = buildControlRoutes({ stateHome });
    for (const body of [{ name: "" }, { name: "x".repeat(121) }, { name: "bad\nname" }, { name: "Draft", path: "/tmp/must-not-create" }, { name: "Draft", style: "interactive" }]) {
      const response = await routes.request("/authoring", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      expect(response.status).toBe(422);
    }
    expect((await routes.request("/authoring", { method: "POST", headers: { "content-type": "application/json" }, body: "{" })).status).toBe(400);
    expect((await routes.request("/authoring", { method: "POST", headers: { "content-type": "application/json", origin: "https://other.example" }, body: JSON.stringify({ name: "Draft" }) })).status).toBe(403);
    expect(existsSync(resolve(stateHome, "drafts"))).toBe(false);
    expect(readdirSync(stateHome)).toEqual([]);
  });

  it("lists drafts by kind, with their newest Kyoshi session", async () => {
    const root = mkdtempSync(join(tmpdir(), "dojofoo-authoring-workspace-"));
    const stateHome = mkdtempSync(join(tmpdir(), "dojofoo-authoring-home-"));
    temporaryPaths.push(root, stateHome);
    mkdirSync(resolve(root, ".dojo"), { recursive: true });
    writeFileSync(resolve(root, ".dojo", "agent-sessions.json"), JSON.stringify({ sessions: [
      { id: "kyoshi-old", agent: "codex", persona: "kyoshi", createdAt: "2026-10-01T10:00:00.000Z" },
      { id: "kyoshi-new", agent: "codex", persona: "kyoshi", createdAt: "2026-10-02T10:00:00.000Z" },
      { id: "kyoshi-mid", agent: "codex", persona: "kyoshi", createdAt: "2026-10-01T12:00:00.000Z" },
      { id: "sensei-newest", agent: "codex", persona: "sensei", createdAt: "2026-10-03T10:00:00.000Z" },
    ] }));
    writeFileSync(resolve(root, "dojo.yaml"), "mode: katas\nname: typescript-patterns\ndescription: Practice TS patterns.\n");
    const workspaceId = observeWorkspacePath(root, { stateHome, now: 100, kind: "draft" });

    const response = await buildControlRoutes({ stateHome, now: 200 }).request("/authoring");

    expect(await response.json()).toEqual([expect.objectContaining({
      workspaceId,
      name: "typescript-patterns",
      sessionId: "kyoshi-new",
    })]);
  });

  it("does not list a learner workspace, even with agent sessions", async () => {
    const root = mkdtempSync(join(tmpdir(), "dojofoo-authoring-workspace-"));
    const stateHome = mkdtempSync(join(tmpdir(), "dojofoo-authoring-home-"));
    temporaryPaths.push(root, stateHome);
    mkdirSync(resolve(root, ".dojo"), { recursive: true });
    writeFileSync(resolve(root, ".dojo", "agent-sessions.json"), JSON.stringify({ sessions: [
      { id: "kyoshi-1", agent: "codex", persona: "kyoshi", createdAt: "2026-10-01T10:00:00.000Z" },
      { id: "sensei-1", agent: "codex", persona: "sensei", createdAt: "2026-10-01T11:00:00.000Z" },
    ] }));
    writeFileSync(resolve(root, "dojo.yaml"), "mode: katas\nname: lessons\ndescription: Learn.\n");
    const workspaceId = observeWorkspacePath(root, { stateHome, now: 100 });

    const routes = buildControlRoutes({ stateHome, now: 200 });
    expect(await (await routes.request("/authoring")).json()).toEqual([]);
    expect((await routes.request(`/authoring/${workspaceId}`, { method: "DELETE" })).status).toBe(422);
  });

  it("lists a freshly installed kata course before its first attempt", async () => {
    const { root, stateHome } = fixture();
    writeFileSync(resolve(root, ".dojorc"), JSON.stringify({
      currentDojo: "starter",
      currentKata: null,
      editor: "code",
      progress: {},
    }));
    mkdirSync(resolve(root, ".dojos", "starter"), { recursive: true });
    writeFileSync(resolve(root, ".dojos", "starter", "dojo.yaml"), [
      "name: '@test/starter'",
      "version: 1.0.0",
      "description: A fresh kata course.",
      "test: echo ok",
      "katas:",
      "  - template: katas/001-first/solution.ts",
    ].join("\n"));
    observeLocalContext(root, { stateHome, now: 100, session: null });

    const response = await buildControlRoutes({ stateHome, now: 200 }).request("/courses");

    expect(await response.json()).toEqual([
      expect.objectContaining({ dojo: "starter", kata: "001-first", runId: expect.any(String) }),
    ]);
  });

  it("lists an interactive course without requiring a current kata", async () => {
    const { root, stateHome } = fixture();
    writeFileSync(resolve(root, ".dojorc"), JSON.stringify({
      currentDojo: "guided",
      currentKata: null,
      editor: null,
    }));
    mkdirSync(resolve(root, ".dojos", "guided"), { recursive: true });
    writeFileSync(resolve(root, ".dojos", "guided", "dojo.json"), JSON.stringify({
      mode: "interactive",
      name: "@test/guided",
      version: "1.0.0",
      description: "A guided lesson.",
      lessons: "lessons.json",
    }));
    writeFileSync(resolve(root, ".dojos", "guided", "lessons.json"), JSON.stringify({ id: "intro", title: "Guided course", steps: [{ id: "read", type: "present", title: "Read", content: "Learn" }, { id: "more", type: "present", title: "More", content: "Continue" }] }));
    observeLocalContext(root, { stateHome, now: 100, session: null });

    const response = await buildControlRoutes({ stateHome, now: 200 }).request("/courses");

    expect(await response.json()).toEqual([
      expect.objectContaining({ dojo: "guided", mode: "interactive", kata: null }),
      expect.objectContaining({ dojo: "starter", mode: "katas", kata: "001-first" }),
    ]);
    const app = buildControlRoutes({ stateHome });
    const descriptor = await (await app.request("/courses/guided")).json();
    expect(descriptor.position).toMatchObject({ lessonTitle: "Guided course", slide: 1, totalSlides: 2 });
    const path = `/learning-sessions/${descriptor.runId}/sensei`;
    const { token } = await (await app.request("/launch-token")).json();
    const headers = { "x-dojofoo-launch-token": token };
    expect((await app.request(path)).status).toBe(403);
    expect((await app.request(path, { headers: { ...headers, origin: "https://example.com" } })).status).toBe(403);
    expect((await app.request("/learning-sessions/missing/sensei", { headers })).status).toBe(404);
    writeFileSync(resolve(root, "AGENTS.md"), "Other agent instructions");
    writeFileSync(resolve(root, ".dojos", "starter", "DOJO.md"), "Other course");
    writeFileSync(resolve(root, ".dojos", "guided", "DOJO.md"), "Teach this course");
    const material = await (await app.request(path, { headers })).json();
    expect(material.context.course.id).toBe("guided");
    expect(material.instructions).toContain("Teach this course");
    expect(material.instructions).toContain("# Interactive teaching");
    expect(material.instructions).not.toContain("native file and shell tools");
    expect(JSON.stringify(material)).not.toMatch(/Other agent instructions|Other course/);
    // The learner moves to the next slide
    vi.stubEnv("DOJOFOO_HOME", stateHome);
    expect((await uiServer.request(`/api/workspaces/${descriptor.workspaceId}/courses/guided/lessons/read/progressions`, { method: "POST" })).status).toBe(200);
    const restarted = buildControlRoutes({ stateHome });
    const resumed = await (await restarted.request(`/learning-sessions/${descriptor.runId}`)).json();
    expect(resumed.position).toMatchObject({ lessonTitle: "Guided course", slide: 2, totalSlides: 2 });
    const courses = await (await restarted.request("/courses")).json();
    expect(courses.find((course: { dojo: string }) => course.dojo === "guided")).toMatchObject({ runId: descriptor.runId, position: resumed.position });
  });

  it("uses durable last activity when no process-level kata is selected", async () => {
    const { root, stateHome } = fixture();
    writeFileSync(resolve(root, ".dojorc"), JSON.stringify({
      currentDojo: "starter",
      currentKata: null,
      editor: "code",
      progress: { starter: { completed: [], lastActive: "001-first" } },
    }));
    mkdirSync(resolve(root, ".dojos", "starter"), { recursive: true });
    writeFileSync(resolve(root, ".dojos", "starter", "dojo.yaml"), [
      "name: '@test/starter'",
      "version: 1.0.0",
      "description: A kata course.",
      "test: echo ok",
      "katas:",
      "  - name: 001-first",
      "    template: katas/001-first/solution.ts",
    ].join("\n"));
    observeLocalContext(root, { stateHome, now: 100, session: null });

    const response = await buildControlRoutes({ stateHome, now: 200 }).request("/courses");

    expect(await response.json()).toEqual([
      expect.objectContaining({ dojo: "starter", kata: "001-first" }),
    ]);
  });

  it("lists a course's Sensei conversations from session records", async () => {
    const { root, stateHome } = fixture();
    writeFileSync(resolve(root, ".dojos", "starter", "dojo.yaml"), [
      "name: '@test/starter'",
      "version: 1.0.0",
      "description: A kata course.",
      "test: echo ok",
      "katas:",
      "  - name: 001-first",
      "    template: katas/001-first/solution.ts",
      "  - name: 002-second",
      "    template: katas/002-second/solution.ts",
    ].join("\n"));
    mkdirSync(resolve(root, ".dojo"), { recursive: true });
    writeFileSync(resolve(root, ".dojo", "agent-sessions.json"), JSON.stringify({ sessions: [
      { id: "session-001", agent: "codex", persona: "sensei", createdAt: "2026-11-01T00:00:00.000Z", courseId: "starter", lessonId: "001-first", revision: 0 },
      { id: "session-002", agent: "codex", persona: "sensei", createdAt: "2026-11-02T00:00:00.000Z", courseId: "starter", lessonId: "002-second", revision: 0 },
      { id: "kyoshi-1", agent: "codex", persona: "kyoshi", createdAt: "2026-11-03T00:00:00.000Z", revision: 0 },
      { id: "other-course", agent: "codex", persona: "sensei", createdAt: "2026-11-03T00:00:00.000Z", courseId: "other", lessonId: "001-first", revision: 0 },
    ] }));
    writeFileSync(resolve(root, ".dojorc"), JSON.stringify({
      currentDojo: "starter",
      currentKata: "002-second",
      editor: "code",
      progress: { starter: { completed: ["001-first"], lastActive: "001-first" } },
    }));
    observeLocalContext(root, { stateHome, now: 100, session: null });

    const response = await buildControlRoutes({ stateHome, now: 200 }).request("/courses");

    expect(await response.json()).toEqual([
      expect.objectContaining({
        kata: "002-second",
        sessionId: "session-002",
        sessions: [
          { lessonId: "002-second", sessionId: "session-002" },
          { lessonId: "001-first", sessionId: "session-001" },
        ],
      }),
    ]);
  });

  it("lists unfinished courses across indexed workspaces", async () => {
    const { root, stateHome } = fixture();
    const secondRoot = mkdtempSync(join(tmpdir(), "dojofoo-control-workspace-"));
    temporaryPaths.push(secondRoot);
    writeFileSync(resolve(secondRoot, ".dojorc"), JSON.stringify({
      currentDojo: "effect-ts",
      currentKata: "002-map",
      editor: null,
      progress: { "effect-ts": { completed: ["001-hello"], lastActive: "002-map" } },
    }));
    mkdirSync(resolve(secondRoot, ".dojos", "effect-ts"), { recursive: true });
    writeFileSync(resolve(secondRoot, ".dojos", "effect-ts", "dojo.yaml"), [
      "name: '@test/effect-ts'",
      "version: 1.0.0",
      "description: An Effect kata course.",
      "test: echo ok",
      "katas:",
      "  - name: 002-map",
      "    template: katas/002-map/solution.ts",
    ].join("\n"));
    observeLocalContext(root, { stateHome, now: 100, session: null });
    observeLocalContext(secondRoot, { stateHome, now: 200, session: null });
    const app = buildControlRoutes({ stateHome, now: 300 });

    const response = await app.request("/courses");
    expect(await response.json()).toEqual([
      expect.objectContaining({ dojo: "effect-ts", kata: "002-map", path: secondRoot }),
      expect.objectContaining({ dojo: "starter", kata: "001-first", path: root }),
    ]);
  });

  it("does not expose an indexed workspace after its course manifest disappears", async () => {
    const { root, stateHome } = fixture();
    observeLocalContext(root, { stateHome, now: 100, session: null });
    rmSync(resolve(root, ".dojos", "starter"), { recursive: true });

    const response = await buildControlRoutes({ stateHome, now: 200 }).request("/courses");

    expect(await response.json()).toEqual([]);
  });

  it("aggregates active runs and sessions from the durable local index", async () => {
    const { root, stateHome } = fixture();
    observeLocalContext(root, {
      stateHome,
      now: 900,
      session: { harness: "codex", nativeId: "thread-123" },
    });
    const app = buildControlRoutes({ stateHome, now: 1_000, activeWindowMs: 200 });

    const overview = await app.request("/overview");
    expect(await overview.json()).toEqual({
      workspaces: 1,
      runs: { total: 1, active: 1, completed: 0 },
      sessions: { total: 1, active: 1 },
      events: 1,
      activeWindowMs: 200,
      generatedAt: 1_000,
    });

    const sessions = await app.request("/sessions?status=active");
    expect(await sessions.json()).toEqual([
      expect.objectContaining({ harness: "codex", nativeId: "thread-123", active: true }),
    ]);

    const courses = await app.request("/courses");
    const courseBody = await courses.json() as Array<{ workspaceId: string }>;
    expect(courseBody).toEqual([
      expect.objectContaining({
        dojo: "starter",
        kata: "001-first",
        path: root,
        workspaceId: expect.any(String),
      }),
    ]);

    const snapshot = await app.request("/snapshot");
    expect(await snapshot.json()).toEqual(expect.objectContaining({
      workspaces: [expect.objectContaining({ path: root })],
      runs: [expect.objectContaining({ dojo: "starter" })],
      sessions: [expect.objectContaining({ nativeId: "thread-123" })],
      events: [expect.objectContaining({ type: "session_attached" })],
      generatedAt: 1_000,
    }));

  });

  it("filters completed runs and returns newest events first", async () => {
    const { root, stateHome } = fixture();
    recordDojoLifecycle(root, "starter", "started", "001-first", { stateHome, now: 100, session: null });
    recordDojoLifecycle(root, "starter", "finished", "001-first", { stateHome, now: 200, session: null });
    const app = buildControlRoutes({ stateHome, now: 300 });

    const runs = await app.request("/runs?status=completed");
    expect(await runs.json()).toEqual([
      expect.objectContaining({ dojo: "starter", completedAt: 200, active: false }),
    ]);

    const events = await app.request("/events?limit=1");
    expect(await events.json()).toEqual([
      expect.objectContaining({ type: "dojo_run_completed", occurredAt: 200 }),
    ]);
  });
});
