import { afterEach, describe, expect, it, vi } from "vitest";
import { app } from "./app";

describe("API error responses", () => {
  it("returns thrown API failures as JSON", async () => {
    const response = await app.request(
      "/api/workspaces/missing/courses/starter/lessons/001-first",
    );

    expect(response.status).toBe(500);
    expect(response.headers.get("content-type")).toContain("application/json");
    await expect(response.json()).resolves.toEqual({
      error: "The selected dojo workspace is no longer available.",
    });
  });
});


afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it("reports the version, build and folder it was started with", async () => {
  vi.stubEnv("DOJO_UI_VERSION", "1.2.3");
  vi.stubEnv("DOJO_UI_BUILD", "build-1");
  vi.stubEnv("DOJO_PROJECT_ROOT", "/courses/draft");
  const response = await app.request("/api/health");
  expect(await response.json()).toMatchObject({ ok: true, version: "1.2.3", build: "build-1", root: "/courses/draft" });
});

it("offers both bundled onboarding courses without contacting the marketplace", async () => {
  const network = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Offline"));
  const response = await app.request("/api/local/courses");
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: "create-your-own-dojo", title: "Create your own dojo" }),
    expect.objectContaining({ id: "how-to-use-dojofoo", title: "How to use dojofoo" }),
  ]));
  expect(network).not.toHaveBeenCalled();
});

it("reports first run and persists anonymous setup outside the workspace", async () => {
  const { mkdtempSync, rmSync, existsSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const home = mkdtempSync(join(tmpdir(), "dojo-setup-"));
  const workspace = join(home, "workspace");
  vi.stubEnv("DOJOFOO_HOME", home);
  vi.stubEnv("DOJO_PROJECT_ROOT", workspace);
  try {
    const initial = await app.request("/api/local/setup");
    expect(initial.status).toBe(200);
    expect(await initial.json()).toMatchObject({ completed: false, workspace, user: { name: "Anonymous" } });
    const saved = await app.request("/api/local/setup", {
      method: "POST", headers: { "Content-Type": "application/json", Origin: "https://dojo.localhost", "X-Forwarded-Host": "dojo.localhost", "X-Forwarded-Proto": "https" },
      body: JSON.stringify({ agents: ["claude", "codex", "pi"], courses: [] }),
    });
    expect(saved.status).toBe(200);
    const resumed = await app.request("/api/local/setup");
    expect(await resumed.json()).toMatchObject({ completed: true, workspace, agents: ["claude", "codex", "pi"], agent: "claude", user: { name: "Anonymous" } });
    expect(existsSync(join(workspace, ".dojorc"))).toBe(false);
    const crossOrigin = await app.request("/api/local/setup", {
      method: "POST", headers: { Origin: "https://evil.example", "Content-Type": "application/json" },
      body: JSON.stringify({ agent: "codex", courses: [] }),
    });
    expect(crossOrigin.status).toBe(403);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

it("answers other requests while a lesson check runs", async () => {
  const { existsSync, mkdirSync, mkdtempSync, writeFileSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join, resolve } = await import("node:path");
  const { observeWorkspacePath } = await import("@dojofoo/config/local-state");
  const root = mkdtempSync(join(tmpdir(), "dojo-slow-check-"));
  vi.stubEnv("DOJOFOO_HOME", join(root, "state"));
  // The built CLI checks a course whose test command runs until the test releases it
  vi.stubEnv("DOJO_CLI", resolve(import.meta.dirname, "../../../cli/dist/index.js"));
  const started = join(root, "check-started");
  const release = join(root, "check-release");
  writeFileSync(join(root, ".dojorc"), JSON.stringify({ currentDojo: "starter", currentKata: null, editor: null, progress: {} }));
  const lesson = join(root, ".dojos/starter/katas/001-first");
  mkdirSync(lesson, { recursive: true });
  mkdirSync(join(root, "katas/001-first"), { recursive: true });
  writeFileSync(join(root, ".dojos/starter/dojo.yaml"), `name: '@test/starter'\nversion: 1.0.0\ndescription: Katas\ntest: "touch ${started}; while [ ! -f ${release} ]; do sleep 0.05; done"\nrunner:\n  adapter: exit-code\nkatas:\n  - name: 001-first\n    template: katas/001-first/solution.ts\n`);
  writeFileSync(join(lesson, "SENSEI.md"), "# First\n\nPractice.\n");
  for (const file of [join(lesson, "solution.ts"), join(root, "katas/001-first/solution.ts")]) writeFileSync(file, "export const answer = 0;\n");
  const workspaceId = observeWorkspacePath(root, { kind: "learner" });
  try {
    let checked = false;
    const check = Promise.resolve(app.request(`/api/workspaces/${workspaceId}/courses/starter/lessons/001-first/checks`, { method: "POST" }))
      .then(response => { checked = true; return response; });
    // The check's test command is running, and stays running until released
    await vi.waitFor(() => expect(existsSync(started)).toBe(true), { timeout: 20_000, interval: 20 });
    const health = await app.request("/api/health");
    expect(health.status).toBe(200);
    expect(checked).toBe(false);
    writeFileSync(release, "");
    const response = await check;
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ data: { attributes: { passed: 1, total: 1, complete: true } } });
  } finally {
    writeFileSync(release, "");
    rmSync(root, { recursive: true, force: true });
  }
}, 30_000);

it("serves the core inventory without executing installed agents", async () => {
  const { existsSync, mkdtempSync, writeFileSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const bin = mkdtempSync(join(tmpdir(), "dojo-agents-"));
  // Each fake agent leaves a mark if anything runs it
  const ran = (name: string) => join(bin, `${name}.ran`);
  for (const name of ["claude", "pi"]) {
    writeFileSync(join(bin, name), `#!/bin/sh\n: > "${ran(name)}"\nexit 23\n`, { mode: 0o755 });
  }
  vi.stubEnv("PATH", bin);
  vi.stubEnv("HOME", bin);
  try {
    const response = await app.request("/api/local/agents");
    expect(await response.json()).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "claude", found: true }),
      expect.objectContaining({ id: "pi", found: true }),
      expect.objectContaining({ id: "codex", found: false }),
    ]));
    expect(existsSync(ran("claude"))).toBe(false);
    expect(existsSync(ran("pi"))).toBe(false);
  } finally { rmSync(bin, { recursive: true, force: true }); }
});

it("installs a chosen bundled course through the CLI, also when the CLI was launched through a package-manager symlink", async () => {
  const { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const root = mkdtempSync(join(tmpdir(), "dojo-starter-symlink-"));
  try {
    // The installed package: its entry finds the bundled course next to itself and records the call
    const distribution = join(root, "package/dist");
    const course = join(distribution, "starters/create-your-own-dojo");
    mkdirSync(course, { recursive: true });
    writeFileSync(join(course, "dojo.yaml"), "name: create-your-own-dojo\n");
    const entry = join(distribution, "index.cjs");
    writeFileSync(entry, `const fs = require("node:fs"); fs.accessSync(require("node:path").join(process.argv[3], "dojo.yaml"));
fs.writeFileSync(${JSON.stringify(join(root, "cli-args.json"))}, JSON.stringify(process.argv.slice(2)));\n`);
    mkdirSync(join(root, ".bin"));
    symlinkSync(entry, join(root, ".bin/dojofoo"));
    const workspace = join(root, "workspace");
    mkdirSync(workspace);
    vi.stubEnv("DOJO_CLI", join(root, ".bin/dojofoo"));
    vi.stubEnv("DOJOFOO_HOME", join(root, "home"));
    vi.stubEnv("DOJO_PROJECT_ROOT", workspace);
    const response = await app.request("/api/local/setup", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agents: ["claude"], courses: ["create-your-own-dojo"] }),
    });
    expect(response.status, await response.clone().text()).toBe(200);
    expect(JSON.parse(readFileSync(join(root, "cli-args.json"), "utf8"))).toEqual(["add", realpathSync(course), "--master", "--agent", "claude"]);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

describe("the workspace a legacy API addresses", () => {
  it("is the configured course root when the request names none, not the server's working directory", async () => {
    const { mkdtempSync, rmSync, writeFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const root = mkdtempSync(join(tmpdir(), "dojo authoring regression "));
    try {
      writeFileSync(join(root, "dojo.yaml"), "name: configured\n");
      vi.stubEnv("DOJO_PROJECT_ROOT", root);
      expect(await (await app.request("/api/authoring/draft")).json()).toMatchObject({ root });
    } finally { rmSync(root, { recursive: true, force: true }); }
  });

  it("is the registered workspace the query or header names, and never falls back to the configured root once it is gone", async () => {
    const { mkdirSync, mkdtempSync, rmSync, writeFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { observeWorkspacePath } = await import("@dojofoo/config/local-state");
    const { WORKSPACE_HEADER } = await import("./control/workspace");
    const scratch = mkdtempSync(join(tmpdir(), "dojo-addressed-workspace-"));
    try {
      const [configured, requested] = ["configured", "requested"].map(name => {
        const path = join(scratch, name);
        mkdirSync(path);
        writeFileSync(join(path, "dojo.yaml"), `name: ${name}\n`);
        return path;
      }) as [string, string];
      vi.stubEnv("DOJO_PROJECT_ROOT", configured);
      vi.stubEnv("DOJOFOO_HOME", join(scratch, "home"));
      const workspaceId = observeWorkspacePath(requested);
      const byQuery = () => app.request(`/api/authoring/draft?workspace=${workspaceId}`);
      const byHeader = () => app.request("/api/authoring/draft", { headers: { [WORKSPACE_HEADER]: workspaceId } });
      for (const request of [byQuery, byHeader]) expect(await (await request()).json()).toMatchObject({ root: requested });
      rmSync(join(requested, "dojo.yaml"));
      for (const request of [byQuery, byHeader]) {
        const response = await request();
        expect(response.status).toBe(500);
        expect(await response.json()).toEqual({ error: "The selected dojo workspace is no longer available." });
      }
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  });
});
