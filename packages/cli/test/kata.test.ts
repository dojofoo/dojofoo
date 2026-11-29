import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { listDojoRuns } from "@dojofoo/config/local-state";
import { add } from "../src/commands/add";
import { kata } from "../src/commands/kata";
import { readCatalog, readDojoRc, resolveAllKatas, writeDojoRc } from "../src/config";
import { captureLog, outsideAnyAgent } from "./support";

// `dojofoo kata`: teaching material, notes, and the lesson checks, which run the course's own test command.
let root: string;
let output: ReturnType<typeof captureLog>;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "dojo-kata-"));
  vi.stubEnv("DOJOFOO_HOME", resolve(root, ".dojofoo-home"));
  outsideAnyAgent();
  output = captureLog();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

const MANIFEST = {
  name: "my-dojo",
  version: "1.0.0",
  description: "test",
  test: "echo test",
  katas: [{ template: "katas/001-basics/solution.ts", name: "001-basics" }],
};

function rc(currentDojo: string, currentKata: string | null) {
  writeFileSync(resolve(root, ".dojorc"), JSON.stringify({ currentDojo, currentKata, editor: null }));
}
const progress = () => (JSON.parse(readFileSync(resolve(root, ".dojorc"), "utf8")).progress ?? {}) as Record<string, { kataIntros?: string[] }>;
/** my-dojo, its 001-basics kata in progress and scaffolded in the workspace, with or without SENSEI.md */
function kataInProgress({ sensei, manifest = MANIFEST }: { sensei?: string; manifest?: object } = {}) {
  rc("my-dojo", "001-basics");
  mkdirSync(resolve(root, ".dojos/my-dojo/katas/001-basics"), { recursive: true });
  writeFileSync(resolve(root, ".dojos/my-dojo/dojo.json"), JSON.stringify(manifest));
  if (sensei) writeFileSync(resolve(root, ".dojos/my-dojo/katas/001-basics/SENSEI.md"), sensei);
  mkdirSync(resolve(root, "katas/001-basics"), { recursive: true });
  writeFileSync(resolve(root, "katas/001-basics/solution.ts"), "// scaffold");
}

describe("kata intro", () => {
  it.each([
    { state: "no dojo active", arrange: () => rc("", null), shows: "No dojo active" },
    { state: "no kata in progress", arrange: () => {
      rc("my-dojo", null);
      mkdirSync(resolve(root, ".dojos/my-dojo"), { recursive: true });
      writeFileSync(resolve(root, ".dojos/my-dojo/dojo.json"), JSON.stringify({ ...MANIFEST, katas: [] }));
    }, shows: "No kata in progress" },
    { state: "a kata in progress", arrange: () => kataInProgress({ sensei: "# Welcome, Student\n\nYour first kata." }), shows: "Welcome, Student" },
    { state: "a kata without SENSEI.md", arrange: () => kataInProgress(), shows: "No SENSEI.mdx or SENSEI.md found" },
  ])("with $state shows $shows", ({ arrange, shows }) => {
    arrange();
    kata(root, ["intro"]);
    expect(output.text()).toContain(shows);
  });

  it("records the kata as introduced only with --done", () => {
    kataInProgress({ sensei: "# Welcome" });
    kata(root, ["intro"]);
    expect(progress()["my-dojo"]?.kataIntros).toBeFalsy();
    kata(root, ["intro", "--done"]);
    expect(progress()["my-dojo"]?.kataIntros).toContain("001-basics");
  });
});

describe("kata", () => {
  it("hands the agent the current kata's SENSEI.md as teaching material", () => {
    kataInProgress({ sensei: "# Sensei says hello" });
    kata(root, []);
    expect(output.text()).toContain("<dojo:sensei>\n# Sensei says hello\n</dojo:sensei>");
  });

  it("says so when the current kata has no SENSEI.md", () => {
    kataInProgress();
    kata(root, []);
    expect(output.text()).toContain("No SENSEI.mdx or SENSEI.md found for 001-basics.");
    expect(output.text()).not.toContain("<dojo:sensei>");
  });

  it.each([[[]], [["intro"]]])("%j hands the agent the learner's notes as <dojo:learnings>, once there are any", (args) => {
    kataInProgress({ sensei: "# Sensei content" });
    kata(root, [...args]);
    expect(output.text()).not.toContain("<dojo:learnings>");
    kata(root, ["--note", "Prior observation"]);
    kata(root, [...args]);
    expect(output.text()).toMatch(/<dojo:learnings>[\s\S]*Prior observation/u);
  });
});

describe("kata --note", () => {
  it("keeps the notes in the course's JOURNAL.md, one section per kata", () => {
    rc("my-dojo", "001-basics");
    mkdirSync(resolve(root, ".dojos/my-dojo"), { recursive: true });

    kata(root, ["--note", "First observation"]);
    kata(root, ["--note", "Second observation"]);
    rc("my-dojo", "002-validation");
    kata(root, ["--note", "Validation note"]);

    expect(output.text()).toContain("Noted for 001-basics");
    const journal = readFileSync(resolve(root, ".dojos/my-dojo/JOURNAL.md"), "utf8");
    expect(journal).toContain("# Learning Journal");
    expect(journal.split("## 001-basics")).toHaveLength(2);
    expect(journal).toMatch(/## 001-basics[\s\S]*- First observation\n- Second observation\n[\s\S]*## 002-validation[\s\S]*- Validation note/u);
  });

  it.each([
    { state: "no dojo active", dojo: "", kata: null, args: ["--note", "test"], error: "No dojo active" },
    { state: "no kata in progress", dojo: "my-dojo", kata: null, args: ["--note", "test"], error: "No kata in progress" },
    { state: "no note text", dojo: "my-dojo", kata: "001-basics", args: ["--note"], error: "Usage:" },
  ])("refuses with $state", ({ dojo, kata: current, args, error }) => {
    rc(dojo, current);
    expect(() => kata(root, args)).toThrow(error);
  });
});

describe("kata --check", () => {
  it("emits the normalized exit-code report as JSON, without agent prompts", () => {
    kataInProgress({ manifest: { ...MANIFEST, runner: { adapter: "exit-code" }, test: "true" } });
    kata(root, ["--check", "--reporter=json"]);
    expect(JSON.parse(output.text())).toEqual({
      total: 1,
      passed: 1,
      failed: 0,
      skipped: 0,
      tests: [{ name: "all tests", suite: [], status: "passed", failureMessages: [] }],
      error: null,
    });
    expect(output.text()).not.toContain("<dojo:prompt>");
  });

  it("normalizes the course's Vitest report: test metadata, duration and the kata's line coverage", () => {
    // The course's test command stands in for Vitest: it writes the report Vitest writes where the CLI asks for it
    kataInProgress({ manifest: { ...MANIFEST, test: "node report.cjs {template}" } });
    const workspacePath = resolve(root, "katas/001-basics/solution.ts");
    writeFileSync(resolve(root, ".dojos/my-dojo/report.json"), JSON.stringify({
      numTotalTests: 2,
      numPassedTests: 1,
      numFailedTests: 0,
      numPendingTests: 1,
      startTime: 100,
      testResults: [{
        name: "/project/katas/001-basics/solution.test.ts",
        startTime: 110,
        endTime: 135,
        assertionResults: [
          { title: "returns a value", fullName: "basics > returns a value", ancestorTitles: ["basics"], status: "passed", duration: 7, failureMessages: [] },
          { title: "handles an edge", fullName: "basics > edge cases > handles an edge", ancestorTitles: ["basics", "edge cases"], status: "pending", failureMessages: [] },
        ],
      }],
      coverageMap: {
        [workspacePath]: {
          statementMap: {
            "0": { start: { line: 2, column: 0 }, end: { line: 2, column: 10 } },
            "1": { start: { line: 3, column: 0 }, end: { line: 3, column: 10 } },
          },
          s: { "0": 1, "1": 0 },
          fnMap: { "0": { name: "example", decl: { start: { line: 2, column: 0 }, end: { line: 2, column: 7 } }, loc: { start: { line: 2, column: 0 }, end: { line: 4, column: 1 } } } },
          f: { "0": 1 },
        },
      },
    }));
    writeFileSync(resolve(root, ".dojos/my-dojo/report.cjs"),
      "require('node:fs').copyFileSync(require('node:path').join(__dirname, 'report.json'), process.env.DOJOFOO_TEST_REPORT);\n");

    kata(root, ["--check", "--reporter=json"]);

    expect(JSON.parse(output.text())).toMatchObject({
      total: 2,
      passed: 1,
      failed: 0,
      skipped: 1,
      durationMs: 35,
      tests: [
        { name: "returns a value", suite: ["basics"], filePath: "/project/katas/001-basics/solution.test.ts", status: "passed", durationMs: 7 },
        { name: "handles an edge", suite: ["basics", "edge cases"], filePath: "/project/katas/001-basics/solution.test.ts", status: "skipped" },
      ],
      coverage: {
        lines: { covered: 1, total: 2, percentage: 50 },
        lineHits: { "2": 1, "3": 1, "4": 1 },
      },
    });
  });

  it("records the agent session as a cassette on --start and refreshes the same cassette on --check", () => {
    const source = resolve(root, "session.jsonl");
    const firstMessage = JSON.stringify({ type: "message", message: { role: "user", content: [{ type: "text", text: "Start next kata" }] } });
    writeFileSync(source, `${firstMessage}\n`);
    vi.stubEnv("DOJOCHO_SESSION_LOG", source);
    rc("my-dojo", null);
    mkdirSync(resolve(root, ".dojos/my-dojo/katas/001-basics"), { recursive: true });
    writeFileSync(resolve(root, ".dojos/my-dojo/dojo.json"), JSON.stringify({ ...MANIFEST, runner: { adapter: "exit-code" }, test: "true" }));
    writeFileSync(resolve(root, ".dojos/my-dojo/katas/001-basics/solution.ts"), "// template");
    const cassettes = () => readdirSync(resolve(root, ".dojo/cassettes")).filter(name => name.endsWith(".jsonl"));
    const entries = (name: string) => JSON.parse(readFileSync(resolve(root, ".dojo/cassettes", name), "utf8")) as unknown[];

    kata(root, ["--start"]);
    const [cassette, ...others] = cassettes();
    expect(others).toEqual([]);
    expect(entries(cassette!)).toHaveLength(1);

    const secondMessage = JSON.stringify({ type: "message", message: { role: "assistant", content: [{ type: "text", text: "Check progress" }] } });
    writeFileSync(source, `${firstMessage}\n${secondMessage}\n`);
    kata(root, ["--check"]);

    expect(cassettes()).toEqual([cassette]);
    expect(entries(cassette!)).toHaveLength(2);
  });

  /** Installs one exit-code course per id in a fresh workspace, through `dojofoo add` */
  async function installCourses(directory: string, ids: string[]) {
    const workspace = resolve(directory, "learning");
    mkdirSync(workspace);
    for (const id of ids) {
      const source = resolve(directory, id);
      const lesson = resolve(source, "lessons/start");
      mkdirSync(lesson, { recursive: true });
      writeFileSync(resolve(source, "dojo.yaml"), `name: ${id}\nversion: 1.0.0\ndescription: Practice\ntest: node {template}\nrunner:\n  adapter: exit-code\nkatas:\n  - name: start\n    template: lessons/start/kata.cjs\n`);
      writeFileSync(resolve(source, "DOJO.md"), "Teach the learner.");
      writeFileSync(resolve(lesson, "SENSEI.md"), "Help without giving the edit.");
      writeFileSync(resolve(lesson, "kata.cjs"), "exports.double = () => { throw Error('Not implemented'); };\n");
      writeFileSync(resolve(lesson, "kata.test.cjs"), "require('node:assert/strict').equal(require('./kata.cjs').double(3), 6);\n");
      await add(workspace, [source]);
    }
    return workspace;
  }
  const solve = (workspace: string, course: string) => {
    const lesson = resolveAllKatas(workspace, { ...readDojoRc(workspace), currentDojo: course }, readCatalog(workspace, course))[0]!;
    writeFileSync(lesson.workspacePath, "exports.double = value => value * 2;\n");
  };
  const lastReport = () => JSON.parse(output.text().split("\n").at(-1)!) as unknown;

  it("--course checks and records completion for that course and leaves currentDojo as it was", async () => {
    const directory = mkdtempSync(resolve(tmpdir(), "dojo-kata-course-"));
    onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
    vi.stubEnv("DOJOFOO_HOME", resolve(directory, "private"));
    const workspace = await installCourses(directory, ["first", "second"]);
    const current = readDojoRc(workspace);
    current.currentDojo = "first";
    current.currentKata = "start";
    writeDojoRc(workspace, current);
    solve(workspace, "second");

    kata(workspace, ["start", "--check", "--course", "second", "--reporter=json"]);

    expect(lastReport()).toMatchObject({ passed: 1, total: 1 });
    const after = readDojoRc(workspace);
    expect(after.currentDojo).toBe("first");
    expect(after.currentKata).toBe("start");
    expect(after.progress?.second?.completed).toEqual(["start"]);
    expect(after.progress?.first?.completed ?? []).toEqual([]);
    // The check's events are the second course's: they finish its run, and the current course's run stays open
    const runs = listDojoRuns({ stateHome: resolve(directory, "private") });
    expect(runs.find(run => run.dojo === "second")?.completedAt).toEqual(expect.any(Number));
    expect(runs.find(run => run.dojo === "first")?.completedAt).toBeNull();
  });

  it("--no-record runs the checks and records no completion", async () => {
    const directory = mkdtempSync(resolve(tmpdir(), "dojo-kata-no-record-"));
    onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
    vi.stubEnv("DOJOFOO_HOME", resolve(directory, "private"));
    const workspace = await installCourses(directory, ["course"]);
    solve(workspace, "course");
    const before = readDojoRc(workspace);

    kata(workspace, ["start", "--check", "--course", "course", "--no-record", "--reporter=json"]);

    expect(lastReport()).toMatchObject({ passed: 1, total: 1 });
    expect(readDojoRc(workspace)).toEqual(before);
    expect(readDojoRc(workspace).progress?.course?.completed ?? []).toEqual([]);
  });
});
