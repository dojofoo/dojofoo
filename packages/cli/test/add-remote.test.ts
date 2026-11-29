import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { captureLog, outsideAnyAgent } from "./support";

// `dojofoo add` and `update` from GitHub, a URL or the registry. The download is the boundary: giget writes the repository's
// files into the staging directory it is given (giget.integration.test.ts runs the real download).
const acquisition = vi.hoisted(() => ({ version: "0.0.1", downloads: [] as string[], files: null as ((directory: string) => void) | null }));

vi.mock("giget", () => ({
  downloadTemplate: vi.fn(async (source: string, { dir: directory }: { dir: string }) => {
    acquisition.downloads.push(source);
    if (acquisition.files) {
      acquisition.files(directory);
      return { dir: directory, source };
    }
    mkdirSync(resolve(directory, "katas", "001-first"), { recursive: true });
    writeFileSync(resolve(directory, "dojo.yaml"), [
      "mode: katas",
      "name: '@test/remote-dojo'",
      `version: ${acquisition.version}`,
      "description: Remote fixture.",
      "test: echo ok",
      "katas:",
      "  - name: 001-first",
      "    template: katas/001-first/solution.ts",
    ].join("\n"));
    writeFileSync(resolve(directory, "DOJO.md"), "# Remote dojo\n");
    writeFileSync(resolve(directory, "katas", "001-first", "SENSEI.md"), "# Sensei\n");
    writeFileSync(resolve(directory, "katas", "001-first", "solution.ts"), "export const value = 1;\n");
    for (const role of ["sensei", "kyoshi"]) {
      mkdirSync(resolve(directory, ".dojo", role, ".eve"), { recursive: true });
      writeFileSync(resolve(directory, ".dojo", role, "instructions.md"), `${role} guidance\n`);
      writeFileSync(resolve(directory, ".dojo", role, ".eve/private.json"), "PRIVATE STATE");
    }
    mkdirSync(resolve(directory, ".dojo/state"), { recursive: true });
    writeFileSync(resolve(directory, ".dojo/state/session.json"), "PRIVATE STATE");
    writeFileSync(resolve(directory, "KYOSHI.md"), "Authoring guidance\n");
    writeFileSync(resolve(directory, "LICENSE"), "Fixture license\n");
    writeFileSync(resolve(directory, ".gitignore"), ".env*\n!.env.example\n");
    writeFileSync(resolve(directory, ".env.local"), "FAKE_FIXTURE=do-not-install\n");
    return { dir: directory, source };
  }),
}));

import { add } from "../src/commands/add";
import { remove } from "../src/commands/remove";
import { update } from "../src/commands/update";
import { flushCourseEvents, resetCourseEventsForTest } from "../src/telemetry";

const roots: string[] = [];

// The course API is the other boundary. Its security checks: none by default, so installs go ahead as they did before them;
// a response is the API's answer about the version `add` asks for, by its hash. Its events endpoint accepts every event
// unless told otherwise; the registry has no courses unless given some.
const api = vi.hoisted(() => ({
  audits: null as ((hash?: string) => unknown) | null,
  events: (_body: Record<string, unknown>) => 202,
  registry: {} as Record<string, unknown>,
  requests: [] as string[],
  auditBodies: [] as unknown[],
  eventBodies: [] as Array<Record<string, unknown>>,
}));
let output: ReturnType<typeof captureLog>;
beforeEach(() => {
  outsideAnyAgent();
  output = captureLog();
  vi.stubEnv("DOJO_API_URL", "https://courses.example.test");
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : undefined;
    if (url.endsWith("/api/v1/events")) {
      api.eventBodies.push(body!);
      return new Response(null, { status: api.events(body!) });
    }
    api.requests.push(url);
    if (url in api.registry) return Response.json(api.registry[url]);
    if (!url.includes("/courses/audit/")) return new Response(null, { status: 404 });
    if (body) api.auditBodies.push(body);
    return api.audits ? Response.json(api.audits(body?.hash as string | undefined)) : new Response(null, { status: 404 });
  }));
});

afterEach(() => {
  resetCourseEventsForTest();
  Object.assign(api, { audits: null, events: () => 202, registry: {}, requests: [], auditBodies: [], eventBodies: [] });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  Object.assign(acquisition, { version: "0.0.1", downloads: [], files: null });
  delete process.env.DOJOFOO_HOME;
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function workspace() {
  const root = mkdtempSync(resolve(tmpdir(), "dojofoo-giget-install-"));
  const state = mkdtempSync(resolve(tmpdir(), "dojofoo-giget-state-"));
  roots.push(root, state);
  process.env.DOJOFOO_HOME = state;
  writeFileSync(resolve(root, ".dojorc"), `${JSON.stringify({
    currentDojo: "",
    currentKata: null,
    editor: null,
    progress: {},
  }, null, 2)}\n`);
  return root;
}
/** The source lock add writes beside the installed course */
const lock = (dojo: string) => JSON.parse(readFileSync(resolve(dojo, ".dojo-source.json"), "utf8")) as Record<string, unknown>;

describe("installing from a remote source", () => {
  it.each([
    { form: "owner/repository", source: "example/remote-dojo", downloads: ["gh:example/remote-dojo"] },
    { form: "an archive URL", source: "https://example.com/dojo.tgz", downloads: ["https://example.com/dojo.tgz"] },
  ])("downloads $form as giget names it", async ({ source, downloads }) => {
    const root = workspace();
    await add(root, [source]);
    expect(acquisition.downloads).toEqual(downloads);
    expect(lock(resolve(root, "courses/remote-dojo"))).toMatchObject({ locator: source });
  });

  it("looks a bare name up in the registry, by default the stable Vercel one, and installs the repository it names", async () => {
    const root = workspace();
    api.registry["https://dojofoo.vercel.app/r/remote-dojo.json"] = {
      name: "remote-dojo", version: "0.0.1", description: "Remote fixture.", source: { type: "github", repository: "example/remote-dojo" },
    };
    await add(root, ["remote-dojo"]);
    expect(api.requests[0]).toBe("https://dojofoo.vercel.app/r/remote-dojo.json");
    expect(acquisition.downloads).toEqual(["gh:example/remote-dojo"]);
  });

  it("rejects the deprecated npm transport with the Git source to use instead", async () => {
    await expect(add(workspace(), ["@dojofoo/starter-kata"])).rejects.toThrow("npx dojofoo add dojofoo/starter-kata");
    expect(acquisition.downloads).toEqual([]);
  });

  it("installs, updates, and removes a remote dojo without changing lifecycle ownership", async () => {
    const root = workspace();

    await add(root, ["example/remote-dojo"]);

    const dojo = resolve(root, "courses", "remote-dojo");
    expect(() => readFileSync(resolve(dojo, ".dojo/kyoshi/instructions.md"))).toThrow();
    expect(() => readFileSync(resolve(dojo, "KYOSHI.md"))).toThrow();
    expect(() => readFileSync(resolve(dojo, ".env.local"))).toThrow();
    expect(readFileSync(resolve(dojo, ".dojo/sensei/instructions.md"), "utf8")).toContain("sensei guidance");
    expect(acquisition.downloads).toEqual(["gh:example/remote-dojo"]);
    expect(lock(dojo)).toEqual({
      version: 1,
      type: "github",
      locator: "example/remote-dojo",
      integrity: expect.stringMatching(/^sha256-/u),
      authoring: false,
    });
    expect(JSON.parse(readFileSync(resolve(root, ".dojorc"), "utf8"))).toMatchObject({
      currentDojo: "remote-dojo",
      currentKata: "001-first",
    });

    acquisition.version = "0.0.2";
    await update(root, ["remote-dojo"]);
    expect(acquisition.downloads).toEqual(["gh:example/remote-dojo", "gh:example/remote-dojo"]);
    expect(readFileSync(resolve(dojo, "dojo.yaml"), "utf8")).toContain("version: 0.0.2");

    // By the repository too, as the source lock names it
    acquisition.version = "0.0.3";
    await update(root, ["example/remote-dojo"]);
    expect(readFileSync(resolve(dojo, "dojo.yaml"), "utf8")).toContain("version: 0.0.3");

    remove(root, ["remote-dojo"]);
    expect(() => readFileSync(resolve(dojo, "dojo.yaml"), "utf8")).toThrow();
    expect(JSON.parse(readFileSync(resolve(root, ".dojorc"), "utf8"))).toMatchObject({
      currentDojo: "",
      currentKata: null,
    });
  });

  it("won't update a course whose source lock isn't one it wrote", async () => {
    const root = workspace();
    await add(root, ["example/remote-dojo"]);
    writeFileSync(resolve(root, "courses/remote-dojo/.dojo-source.json"), JSON.stringify({ version: 1, type: "gitlab", locator: "example/remote-dojo" }));
    await expect(update(root, ["remote-dojo"])).rejects.toThrow('No installed source found for "remote-dojo"');
    expect(acquisition.downloads).toHaveLength(1);
  });

  it("requires removing a course before installing it in a different workspace", async () => {
    const first = workspace();
    const home = process.env.DOJOFOO_HOME;
    const second = workspace();
    process.env.DOJOFOO_HOME = home;
    await add(first, ["example/remote-dojo"]);
    await expect(add(second, ["example/remote-dojo"])).rejects.toThrow("Remove the existing installation first");
    remove(first, ["remote-dojo"]);
    await add(second, ["example/remote-dojo"]);
    expect(lock(resolve(second, "courses/remote-dojo")).locator).toBe("example/remote-dojo");
  });

  it("keeps authoring guidance and the license on update without course Kyoshi overrides", async () => {
    const root = workspace();
    await add(root, ["example/remote-dojo", "--master"]);
    const dojo = resolve(root, "courses/remote-dojo");
    expect(JSON.parse(readFileSync(resolve(root, ".dojorc"), "utf8")).currentKata).toBeNull();
    expect(readFileSync(resolve(dojo, "KYOSHI.md"), "utf8")).toContain("Authoring guidance");
    expect(() => readFileSync(resolve(dojo, ".dojo/kyoshi/instructions.md"), "utf8")).toThrow();
    expect(readFileSync(resolve(dojo, "LICENSE"), "utf8")).toBe("Fixture license\n");
    for (const path of [".dojo/state/session.json", ".dojo/kyoshi/.eve/private.json", ".dojo/sensei/.eve/private.json", ".env.local"]) {
      expect(() => readFileSync(resolve(dojo, path)), path).toThrow();
    }
    expect(lock(dojo).authoring).toBe(true);
    acquisition.version = "0.0.2";
    await update(root, ["remote-dojo"]);
    expect(() => readFileSync(resolve(dojo, ".dojo/kyoshi/instructions.md"), "utf8")).toThrow();
    expect(lock(dojo).authoring).toBe(true);
  });

  it("can opt an unchanged learner installation into authoring without a new upstream version", async () => {
    const root = workspace();
    await add(root, ["example/remote-dojo"]);
    await add(root, ["example/remote-dojo", "--master", "--force"]);
    const dojo = resolve(root, "courses/remote-dojo");
    expect(readFileSync(resolve(dojo, "KYOSHI.md"), "utf8")).toContain("Authoring guidance");
    expect(lock(dojo).authoring).toBe(true);
  });
});

describe("registering a GitHub install with the course API", () => {
  it("reports the repository as the course, and keeps a failed registration for the next command", async () => {
    const root = workspace();
    let registrations = 0;
    api.events = body => body.event === "installed" && registrations++ === 0 ? 503 : 202;

    await add(root, ["example/remote-dojo"]);
    await flushCourseEvents();

    const installed = { courseId: "example/remote-dojo", event: "installed", source: { type: "github", repository: "example/remote-dojo", integrity: expect.stringMatching(/^sha256-/u) } };
    // The kata add starts is the repository's too, as its source lock names it, not its manifest's @test/remote-dojo
    expect(api.eventBodies).toEqual([expect.objectContaining(installed), expect.objectContaining({ courseId: "example/remote-dojo", event: "started", kata: "001-first" })]);
    const outbox = resolve(root, ".dojo/registration-outbox.json");
    expect(JSON.parse(readFileSync(outbox, "utf8"))).toMatchObject({ version: 1, registrations: [{ courseId: "example/remote-dojo", source: { repository: "example/remote-dojo" } }] });

    // The next command in the workspace
    vi.stubEnv("DOJO_PROJECT_ROOT", root);
    await flushCourseEvents();

    expect(api.eventBodies).toHaveLength(3);
    expect(api.eventBodies[2]).toMatchObject(installed);
    expect(existsSync(outbox)).toBe(false);
  });
});

describe("the course API's security checks", () => {
  it("approves a download by the checks of its own version, which Git's tree hash names as the course API does", async () => {
    acquisition.files = (directory) => {
      mkdirSync(resolve(directory, "katas/001-first"), { recursive: true });
      mkdirSync(resolve(directory, "empty"));
      writeFileSync(resolve(directory, "dojo.yaml"), "mode: katas\nname: '@test/audited'\nversion: 0.0.1\ndescription: Audited fixture.\ntest: echo ok\nkatas:\n  - name: 001-first\n    template: katas/001-first/solution.ts\n");
      writeFileSync(resolve(directory, "katas.md"), "# Notes\n");
      writeFileSync(resolve(directory, "katas/001-first/KATA.md"), "# First\n");
      writeFileSync(resolve(directory, "katas/001-first/solution.ts"), "export const value = 1;\n");
      writeFileSync(resolve(directory, "prepare.sh"), "#!/bin/sh\n");
      chmodSync(resolve(directory, "prepare.sh"), 0o755);
      symlinkSync("katas/001-first/KATA.md", resolve(directory, "link.md"));
    };
    // `git add -A && git write-tree` over the same files: the executable bit, the symlink and Git's order (katas.md before
    // katas/) count, the empty directory doesn't. The course API has passed that version only.
    const version = "28b3a8455bccc40a108cc27a59b36c7e81f7e497";
    api.audits = () => ({ status: "enabled", hash: version,
      audits: [{ provider: "Dojo", status: "pass", riskLevel: "NONE", summary: "No risks detected", hash: version, findings: [] }] });

    await add(workspace(), ["example/audited"]);

    expect(output.text()).toContain("Security checks: Dojo pass");
    expect(output.text()).toContain('Dojo "audited" added.');
  });

  it("won't install a course that failed its security checks", async () => {
    const root = workspace();
    api.audits = (hash) => ({
      status: "trial",
      hash,
      audits: [{ provider: "Dojo", status: "fail", riskLevel: "HIGH", summary: "1 finding: runs a postinstall script on install", hash, findings: [{ message: "runs a postinstall script on install", path: "package.json" }] }],
    });

    await expect(add(root, ["example/remote-dojo", "--yes"])).rejects.toThrow(/example\/remote-dojo failed its security checks[\s\S]*package\.json: runs a postinstall script on install/u);
    expect(api.requests).toEqual(["https://courses.example.test/api/v1/courses/audit/example/remote-dojo"]);
    expect(() => readFileSync(resolve(root, "courses", "remote-dojo", "DOJO.md"))).toThrow();
  });

  it("asks before installing a course with warnings, unless told --yes", async () => {
    const root = workspace();
    api.audits = (hash) => ({
      status: "enabled",
      hash,
      audits: [{ provider: "Cisco Skill Scanner", status: "warn", riskLevel: "MEDIUM", summary: "1 finding: Installs an unpinned tool.", hash, findings: [{ message: "Installs an unpinned tool." }] }],
    });

    await expect(add(root, ["example/remote-dojo"])).rejects.toThrow("Run again with --yes to install example/remote-dojo anyway.");
    await add(root, ["example/remote-dojo", "--yes"]);
    expect(readFileSync(resolve(root, "courses", "remote-dojo", "DOJO.md"), "utf8")).toContain("Remote dojo");
  });

  it("doesn't take another version's checks for the one it downloaded", async () => {
    const root = workspace();
    // GitHub moved on between the download and the API's fetch: the API checked a newer version
    api.audits = () => ({
      status: "enabled",
      hash: "a-newer-version",
      audits: [{ provider: "Dojo", status: "pass", riskLevel: "NONE", summary: "No risks detected", hash: "a-newer-version", findings: [] }],
    });

    await expect(add(root, ["example/remote-dojo"])).rejects.toThrow("Run again with --yes to install example/remote-dojo anyway.");
    expect(() => readFileSync(resolve(root, "courses", "remote-dojo", "DOJO.md"))).toThrow();
    expect(output.text()).toMatch(/^example\/remote-dojo hasn't been checked at the version just downloaded:[\s\S]*Dojo {2}pass {2}No risks detected \(another version\)/mu);
    expect(output.text()).not.toContain("Security checks: Dojo pass");

    await add(root, ["example/remote-dojo", "--yes"]);
    expect(readFileSync(resolve(root, "courses", "remote-dojo", "DOJO.md"), "utf8")).toContain("Remote dojo");
  });

  it("checks with telemetry off too, sending only the repository and the version's hash", async () => {
    vi.stubEnv("DO_NOT_TRACK", "1");
    api.audits = (hash) => ({ status: "trial", hash, audits: [{ provider: "Dojo", status: "fail", riskLevel: "HIGH", summary: "", hash, findings: [] }] });

    await expect(add(workspace(), ["example/remote-dojo"])).rejects.toThrow("example/remote-dojo failed its security checks");
    expect(api.requests).toEqual(["https://courses.example.test/api/v1/courses/audit/example/remote-dojo"]);
    expect(api.auditBodies).toEqual([{ hash: expect.stringMatching(/^[0-9a-f]{40}$/u) }]);
  });

  it("says the checks were unavailable when the course API doesn't answer, and installs", async () => {
    const root = workspace();
    api.audits = () => {
      throw new TypeError("fetch failed");
    };

    await add(root, ["example/remote-dojo"]);
    expect(output.text()).toContain("Security checks unavailable for example/remote-dojo: the course API didn't answer.");
    expect(readFileSync(resolve(root, "courses", "remote-dojo", "DOJO.md"), "utf8")).toContain("Remote dojo");
  });
});
