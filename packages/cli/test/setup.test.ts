import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AGENTS, parseAgentSelection, setup } from "../src/commands/setup";
import { captureLog, outsideAnyAgent } from "./support";

// `dojofoo install` (and its alias `setup`). The terminal prompt is the boundary: a test answers it with the agents it picks.
let root: string;
let output: ReturnType<typeof captureLog>;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "dojo-setup-"));
  outsideAnyAgent();
  output = captureLog();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

const neverAsked = async (): Promise<never> => { throw new Error("asked which agents to set up"); };
const install = (args: string[], answer: () => Promise<Array<keyof typeof AGENTS>> = neverAsked) => setup(root, args, answer);
/** The agents a workspace has command folders for; the canonical .agents folder every setup writes isn't one. */
const configured = () => ["claude", "opencode", "codex", "pi"].filter(agent => existsSync(resolve(root, `.${agent}`)));

describe("choosing the agents", () => {
  it.each([
    { args: ["--agent", "opencode"], environment: {}, agents: ["opencode"], ready: "Dojo ready." },
    { args: ["--agent=codex,pi"], environment: {}, agents: ["codex", "pi"], ready: "Dojo ready." },
    { args: ["--claude"], environment: {}, agents: ["claude"], ready: "Dojo ready." },
    { args: [], environment: { CLAUDECODE: "1" }, agents: ["claude"], ready: "Dojo ready (detected from env: claude)." },
  ])("$args with $environment sets up $agents without asking", async ({ args, environment, agents, ready }) => {
    for (const [name, value] of Object.entries(environment)) vi.stubEnv(name, value);
    await install(args);
    expect(configured()).toEqual(agents);
    expect(output.text()).toContain(ready);
  });

  it("asks which agents to set up when none is named or detected, once the workspace is scaffolded", async () => {
    let scaffoldedWhenAsked = false;
    await install([], async () => {
      scaffoldedWhenAsked = existsSync(resolve(root, ".dojo/config.yaml"));
      return ["opencode", "pi"];
    });
    expect(scaffoldedWhenAsked).toBe(true);
    expect(configured()).toEqual(["opencode", "pi"]);
    expect(output.text()).toContain("Dojo ready");
    expect(output.text()).toMatch(/Start learning: +npx dojofoo$/m);
    expect(output.text()).not.toContain("/kata");
  });

  it("names the --agent flag and configures no agent when none is chosen", async () => {
    await install([], async () => []);
    expect(output.text()).toBe("No coding agents selected. Run npx dojofoo install --agent opencode,codex,pi,agy when you're ready.");
    expect(existsSync(resolve(root, ".dojo/config.yaml"))).toBe(true);
    expect(existsSync(resolve(root, ".agents"))).toBe(false);
  });

  // Kept at the helper: the prompt that uses it reads process.stdin itself, so a test can't type an answer into `install`
  it.each([
    ["1, 3", ["opencode", "pi"]],
    ["codex opencode", ["codex", "opencode"]],
    ["2,2", ["codex"]],
    ["antigravity", ["agy"]],
    ["4", ["agy"]],
    ["grok", null],
  ] as const)("reads the typed answer %j as %j", (answer, agents) => {
    expect(parseAgentSelection(answer)).toEqual(agents);
  });
});

describe("the workspace install writes", () => {
  it("is YAML workspace settings, without a JavaScript project", async () => {
    await install(["--codex"]);
    expect(existsSync(resolve(root, ".dojo/config.yaml"))).toBe(true);
    for (const file of ["dojo.config.ts", "package.json", "tsconfig.json", ".dojorc"]) {
      expect(existsSync(resolve(root, file)), file).toBe(false);
    }
  });

  // Where each agent reads its commands, and whether it gets a settings file
  const LAYOUT = [
    { agent: "claude", commands: ".claude/commands", settings: ".claude/settings.json" },
    { agent: "opencode", commands: ".opencode/commands", settings: null },
    { agent: "codex", commands: ".codex/commands", settings: null },
    { agent: "pi", commands: ".pi/prompts", settings: null },
    // Antigravity reads the canonical .agents/commands directly
    { agent: "agy", commands: null, settings: null },
  ] as const;

  it("has a layout row for every agent install knows", () => {
    expect(LAYOUT.map(({ agent }) => agent).sort()).toEqual(Object.keys(AGENTS).sort());
  });

  it.each(LAYOUT)("for $agent: canonical commands, links to them, one skill and the settings", async ({ agent, commands, settings }) => {
    await install(["--agent", agent]);

    for (const name of ["dojo", "kata"]) {
      const canonical = resolve(root, ".agents/commands", `${name}.md`);
      expect(lstatSync(canonical).isFile()).toBe(true);
      if (commands) {
        const link = resolve(root, commands, `${name}.md`);
        expect(readlinkSync(link)).toBe(`../../.agents/commands/${name}.md`);
        expect(readFileSync(link, "utf8")).toBe(readFileSync(canonical, "utf8"));
      }
    }
    const kataCommand = readFileSync(resolve(root, ".agents/commands/kata.md"), "utf8");
    expect(kataCommand).toContain("npx dojofoo status");
    expect(kataCommand).not.toContain("`dojo status`");
    expect(existsSync(resolve(root, ".agents/skills/dojofoo/SKILL.md"))).toBe(true);
    if (commands) expect(existsSync(resolve(root, commands, "../skills"))).toBe(false);
    for (const other of [".claude/settings.json", ".opencode/settings.json", ".codex/settings.json", ".pi/settings.json", ".agents/settings.json"]) {
      expect(existsSync(resolve(root, other)), other).toBe(other === settings);
    }
    if (settings) {
      const { allow } = JSON.parse(readFileSync(resolve(root, settings), "utf8")).permissions;
      expect(allow).toContain("Bash(npx dojofoo *)");
      expect(allow).not.toContain("Agent(sensei)");
    }
  });

  it("adds its settings to the learner's settings.json, which keeps its keys, values and list order", async () => {
    mkdirSync(resolve(root, ".claude"), { recursive: true });
    writeFileSync(resolve(root, ".claude/settings.json"), JSON.stringify({
      model: "opus",
      permissions: { allow: ["Bash(git status)", "Bash(npx dojofoo)"], deny: ["Read(secrets/**)", "Grep(.dojos/**)"], defaultMode: "plan" },
      hooks: { Stop: [{ hooks: [{ type: "command", command: "say done" }] }] },
    }));

    await install(["--claude"]);

    expect(JSON.parse(readFileSync(resolve(root, ".claude/settings.json"), "utf8"))).toEqual({
      model: "opus",
      permissions: {
        allow: ["Bash(git status)", "Bash(npx dojofoo)", "Bash(npx dojofoo *)"],
        deny: ["Read(secrets/**)", "Grep(.dojos/**)", "Read(.dojos/**)", "Glob(.dojos/**)"],
        defaultMode: "plan",
      },
      hooks: { Stop: [{ hooks: [{ type: "command", command: "say done" }] }] },
    });
  });

  it("leaves a settings.json that isn't valid JSON as it is, with one warning", async () => {
    mkdirSync(resolve(root, ".claude"), { recursive: true });
    const broken = "{\n  // the learner's own\n  \"model\": \"opus\",\n}\n";
    writeFileSync(resolve(root, ".claude/settings.json"), broken);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await install(["--claude"]);

    expect(readFileSync(resolve(root, ".claude/settings.json"), "utf8")).toBe(broken);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toContain(".claude/settings.json");
  });
});

describe("install --skills", () => {
  it("installs one canonical skill without agent commands or agent-specific copies", async () => {
    await install(["--skills", "--opencode", "--codex"]);

    expect(output.text()).toBe("Dojofoo skill installed in .agents/skills/dojofoo.");
    expect(readFileSync(resolve(root, ".agents/skills/dojofoo/SKILL.md"), "utf8")).toContain("dojo_lesson_verify");
    expect(existsSync(resolve(root, ".opencode/skills/dojofoo"))).toBe(false);
    expect(existsSync(resolve(root, ".codex/skills/dojofoo"))).toBe(false);
    expect(existsSync(resolve(root, ".agents/commands"))).toBe(false);
  });

  it("refreshes the agents already configured, without asking, and drops their legacy skill links", async () => {
    const legacyDirectory = resolve(root, ".codex/skills");
    const canonical = resolve(root, ".agents/skills/dojofoo");
    mkdirSync(legacyDirectory, { recursive: true });
    mkdirSync(canonical, { recursive: true });
    symlinkSync(relative(legacyDirectory, canonical), resolve(legacyDirectory, "dojofoo"), "dir");

    await install(["--skills"]);

    expect(existsSync(resolve(root, ".agents/skills/dojofoo/SKILL.md"))).toBe(true);
    expect(existsSync(resolve(legacyDirectory, "dojofoo"))).toBe(false);
  });

  it("asks when no agent is configured or detected", async () => {
    const asked = vi.fn(async () => ["pi" as const]);
    await install(["--skills"], asked);
    expect(asked).toHaveBeenCalledOnce();
    expect(existsSync(resolve(root, ".agents/skills/dojofoo/SKILL.md"))).toBe(true);
  });
});
