import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The download is the boundary: giget writes the repository's files into the staging directory it is given
const acquisition = vi.hoisted(() => ({ version: "0.0.1", downloads: [] as string[] }));

vi.mock("giget", () => ({
  downloadTemplate: vi.fn(async (source: string, { dir: directory }: { dir: string }) => {
    acquisition.downloads.push(source);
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
import { readInstalledSource } from "../src/source";

const roots: string[] = [];

it("requires removing a course before installing it in a different workspace", async () => {
  const first = workspace();
  const home = process.env.DOJOFOO_HOME;
  const second = workspace();
  process.env.DOJOFOO_HOME = home;
  await add(first, ["example/remote-dojo"]);
  await expect(add(second, ["example/remote-dojo"])).rejects.toThrow("Remove the existing installation first");
  remove(first, ["remote-dojo"]);
  await add(second, ["example/remote-dojo"]);
  expect(readInstalledSource(resolve(second, "courses/remote-dojo"))?.locator).toBe("example/remote-dojo");
});

// The course API's checks: none by default, so installs go ahead as they did before them. A response is the API's
// answer about the version `add` asks for, by its hash
const audits = vi.hoisted(() => ({
  response: null as ((hash?: string) => unknown) | null,
  requests: [] as string[],
  bodies: [] as unknown[],
}));
beforeEach(() => {
  vi.stubEnv("DOJO_API_URL", "https://courses.example.test");
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    audits.requests.push(url);
    const body = init?.body ? JSON.parse(String(init.body)) as { hash?: string } : undefined;
    if (body) audits.bodies.push(body);
    return audits.response ? Response.json(audits.response(body?.hash)) : new Response(null, { status: 404 });
  }));
});

afterEach(() => {
  audits.response = null;
  audits.requests.length = 0;
  audits.bodies.length = 0;
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  acquisition.version = "0.0.1";
  acquisition.downloads.length = 0;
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

describe("Giget-backed dojo lifecycle", () => {
  it("installs, updates, and removes a remote dojo without changing lifecycle ownership", async () => {
    const root = workspace();

    await add(root, ["example/remote-dojo"]);

    const dojo = resolve(root, "courses", "remote-dojo");
    expect(() => readFileSync(resolve(dojo, ".dojo/kyoshi/instructions.md"))).toThrow();
    expect(() => readFileSync(resolve(dojo, "KYOSHI.md"))).toThrow();
    expect(() => readFileSync(resolve(dojo, ".env.local"))).toThrow();
    expect(readFileSync(resolve(dojo, ".dojo/sensei/instructions.md"), "utf8")).toContain("sensei guidance");
    expect(acquisition.downloads).toEqual(["gh:example/remote-dojo"]);
    expect(readInstalledSource(dojo)).toMatchObject({
      type: "github",
      locator: "example/remote-dojo",
      integrity: expect.stringMatching(/^sha256-/u),
    });
    expect(JSON.parse(readFileSync(resolve(root, ".dojorc"), "utf8"))).toMatchObject({
      currentDojo: "remote-dojo",
      currentKata: "001-first",
    });

    acquisition.version = "0.0.2";
    await update(root, ["remote-dojo"]);
    expect(acquisition.downloads).toEqual(["gh:example/remote-dojo", "gh:example/remote-dojo"]);
    expect(readFileSync(resolve(dojo, "dojo.yaml"), "utf8")).toContain("version: 0.0.2");

    remove(root, ["remote-dojo"]);
    expect(() => readFileSync(resolve(dojo, "dojo.yaml"), "utf8")).toThrow();
    expect(JSON.parse(readFileSync(resolve(root, ".dojorc"), "utf8"))).toMatchObject({
      currentDojo: "",
      currentKata: null,
    });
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
    expect(readInstalledSource(dojo)?.authoring).toBe(true);
    acquisition.version = "0.0.2";
    await update(root, ["remote-dojo"]);
    expect(() => readFileSync(resolve(dojo, ".dojo/kyoshi/instructions.md"), "utf8")).toThrow();
    expect(readInstalledSource(dojo)?.authoring).toBe(true);
  });

  it("can opt an unchanged learner installation into authoring without a new upstream version", async () => {
    const root = workspace();
    await add(root, ["example/remote-dojo"]);
    await add(root, ["example/remote-dojo", "--master", "--force"]);
    const dojo = resolve(root, "courses/remote-dojo");
    expect(readFileSync(resolve(dojo, "KYOSHI.md"), "utf8")).toContain("Authoring guidance");
    expect(readInstalledSource(dojo)?.authoring).toBe(true);
  });

  it("won't install a course that failed its security checks", async () => {
    const root = workspace();
    audits.response = (hash) => ({
      status: "trial",
      hash,
      audits: [{ provider: "Dojo", status: "fail", riskLevel: "HIGH", summary: "1 finding: runs a postinstall script on install", hash, findings: [{ message: "runs a postinstall script on install", path: "package.json" }] }],
    });

    await expect(add(root, ["example/remote-dojo", "--yes"])).rejects.toThrow(/example\/remote-dojo failed its security checks[\s\S]*package\.json: runs a postinstall script on install/u);
    expect(audits.requests).toEqual(["https://courses.example.test/api/v1/courses/audit/example/remote-dojo"]);
    expect(() => readFileSync(resolve(root, "courses", "remote-dojo", "DOJO.md"))).toThrow();
  });

  it("asks before installing a course with warnings, unless told --yes", async () => {
    const root = workspace();
    audits.response = (hash) => ({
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
    const log = vi.spyOn(console, "log");
    // GitHub moved on between the download and the API's fetch: the API checked a newer version
    audits.response = () => ({
      status: "enabled",
      hash: "a-newer-version",
      audits: [{ provider: "Dojo", status: "pass", riskLevel: "NONE", summary: "No risks detected", hash: "a-newer-version", findings: [] }],
    });

    await expect(add(root, ["example/remote-dojo"])).rejects.toThrow("Run again with --yes to install example/remote-dojo anyway.");
    expect(() => readFileSync(resolve(root, "courses", "remote-dojo", "DOJO.md"))).toThrow();
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/^example\/remote-dojo hasn't been checked at the version just downloaded:[\s\S]*Dojo {2}pass {2}No risks detected \(another version\)/u));
    expect(log).not.toHaveBeenCalledWith(expect.stringContaining("Security checks: Dojo pass"));

    await add(root, ["example/remote-dojo", "--yes"]);
    expect(readFileSync(resolve(root, "courses", "remote-dojo", "DOJO.md"), "utf8")).toContain("Remote dojo");
    log.mockRestore();
  });

  it("checks with telemetry off too, sending only the repository and the version's hash", async () => {
    vi.stubEnv("DO_NOT_TRACK", "1");
    audits.response = (hash) => ({ status: "trial", hash, audits: [{ provider: "Dojo", status: "fail", riskLevel: "HIGH", summary: "", hash, findings: [] }] });

    await expect(add(workspace(), ["example/remote-dojo"])).rejects.toThrow("example/remote-dojo failed its security checks");
    expect(audits.requests).toEqual(["https://courses.example.test/api/v1/courses/audit/example/remote-dojo"]);
    expect(audits.bodies).toEqual([{ hash: expect.stringMatching(/^[0-9a-f]{40}$/u) }]);
  });

  it("says the checks were unavailable when the course API doesn't answer, and installs", async () => {
    const root = workspace();
    const log = vi.spyOn(console, "log");
    audits.response = () => {
      throw new TypeError("fetch failed");
    };

    await add(root, ["example/remote-dojo"]);
    expect(log).toHaveBeenCalledWith("Security checks unavailable for example/remote-dojo: the course API didn't answer.");
    expect(readFileSync(resolve(root, "courses", "remote-dojo", "DOJO.md"), "utf8")).toContain("Remote dojo");
    log.mockRestore();
  });
});
