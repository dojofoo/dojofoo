import { existsSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parse } from "yaml";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { add } from "../src/commands/add";
import { kata } from "../src/commands/kata";
import { remove } from "../src/commands/remove";
import { readCatalog, readDojoRc, resolveAllKatas, writeDojoRc } from "../src/config";
import { flushCourseEvents, resetCourseEventsForTest } from "../src/telemetry";
import { captureLog, outsideAnyAgent } from "./support";

// `dojofoo add` from a local course folder, and `dojofoo remove`.
let directory: string;
let root: string;
let output: ReturnType<typeof captureLog>;
beforeEach(() => {
  directory = mkdtempSync(resolve(tmpdir(), "dojo-add-"));
  root = resolve(directory, "learning");
  mkdirSync(root);
  vi.stubEnv("DOJOFOO_HOME", resolve(directory, "private"));
  outsideAnyAgent();
  output = captureLog();
});
afterEach(() => {
  resetCourseEventsForTest();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  rmSync(directory, { recursive: true, force: true });
});

/** A one-lesson course folder beside the workspace, with any extra files */
function course(id: string, files: Record<string, string> = {}) {
  const source = resolve(directory, id);
  mkdirSync(resolve(source, "lessons/start"), { recursive: true });
  writeFileSync(resolve(source, "dojo.yaml"), `name: ${id}\nversion: 1.0.0\ndescription: Practice\ntest: node {template}\nrunner:\n  adapter: exit-code\nkatas:\n  - name: start\n    template: lessons/start/kata.cjs\n`);
  writeFileSync(resolve(source, "lessons/start/kata.cjs"), "exports.double = () => 0;\n");
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(resolve(source, path, ".."), { recursive: true });
    writeFileSync(resolve(source, path), content);
  }
  return source;
}

it("installs two chapter courses visibly, runs their actual lesson checks and saves independent YAML progress", async () => {
  for (const id of ["first", "second"]) {
    const source = resolve(directory, id);
    const lesson = resolve(source, "chapters/01/lessons/01");
    mkdirSync(lesson, { recursive: true });
    writeFileSync(resolve(source, "dojo.yaml"), `name: ${id}\nversion: 1.0.0\ndescription: Practice\ntest: node {template}\nrunner:\n  adapter: exit-code\nchapters:\n  - id: foundations\n    title: Foundations\n    path: chapters/01\n    lessons:\n      - id: start\n        title: Start\n        template: chapters/01/lessons/01/kata.cjs\n`);
    writeFileSync(resolve(source, "DOJO.md"), "Teach the learner.");
    writeFileSync(resolve(lesson, "SENSEI.md"), "Help without giving the edit.");
    writeFileSync(resolve(lesson, "README.md"), "Double the supplied number.");
    writeFileSync(resolve(lesson, "kata.cjs"), "exports.double = () => { throw Error('Not implemented'); };\n");
    writeFileSync(resolve(lesson, "kata.test.cjs"), "require('node:assert/strict').equal(require('./kata.cjs').double(3), 6);\n");
    mkdirSync(resolve(source, ".dojo/sensei"), { recursive: true });
    writeFileSync(resolve(source, ".dojo/sensei/instructions.md"), `Teach ${id}.`);
    mkdirSync(resolve(source, ".dojo/kyoshi"), { recursive: true });
    writeFileSync(resolve(source, ".dojo/kyoshi/instructions.md"), "PRIVATE AUTHORING");
    await add(root, [source]);
    expect(readFileSync(resolve(root, "courses", id, ".dojo/sensei/instructions.md"), "utf8")).toBe(`Teach ${id}.`);
    expect(existsSync(resolve(root, "courses", id, ".dojo/kyoshi"))).toBe(false);
  }
  expect(existsSync(resolve(root, "package.json"))).toBe(false);
  expect(existsSync(resolve(root, ".dojos"))).toBe(false);
  expect(existsSync(resolve(root, ".dojorc"))).toBe(false);
  const rc = readDojoRc(root);
  rc.currentDojo = "first";
  rc.currentKata = "start";
  writeDojoRc(root, rc);
  const selected = resolveAllKatas(root, readDojoRc(root), readCatalog(root, "first"))[0]!;
  expect(selected.workspacePath).toBe(resolve(root, "courses/first/chapters/01/lessons/01/kata.cjs"));
  writeFileSync(selected.workspacePath, "exports.double = value => value * 2;\n");
  kata(root, ["--check", "--reporter=json"]);
  const first = parse(readFileSync(resolve(root, "courses/first/dojo.yaml"), "utf8"));
  expect(first.progress.lessons.start.status).toBe("completed");
  const second = parse(readFileSync(resolve(root, "courses/second/dojo.yaml"), "utf8"));
  expect(second.progress?.lessons?.start?.status).not.toBe("completed");
  expect(readFileSync(resolve(root, "courses/second/chapters/01/lessons/01/kata.cjs"), "utf8")).toContain("Not implemented");
  await expect(add(root, [resolve(directory, "first"), "--force"])).rejects.toThrow("preserve your files");
  expect(readFileSync(selected.workspacePath, "utf8")).toContain("value * 2");
  expect(parse(readFileSync(resolve(root, "courses/first/dojo.yaml"), "utf8")).progress.lessons.start.status).toBe("completed");
  const progress = readDojoRc(root);
  progress.currentDojo = "second";
  progress.currentKata = "start";
  progress.progress!.second!.completed = ["start"];
  writeDojoRc(root, progress);
  await add(root, [resolve(directory, "second"), "--force"]);
  expect(parse(readFileSync(resolve(root, "courses/second/dojo.yaml"), "utf8")).progress.lessons.start.status).toBe("completed");
  const localEnvironment = resolve(root, "courses/second/.env.local");
  writeFileSync(localEnvironment, "LOCAL_FIXTURE=preserve-me\n");
  await expect(add(root, [resolve(directory, "second"), "--force"])).rejects.toThrow("preserve your files");
  expect(readFileSync(localEnvironment, "utf8")).toBe("LOCAL_FIXTURE=preserve-me\n");
});

it("runs the course's prepare.sh on add and its teardown.sh on remove, in the course with PROJECT_ROOT set", async () => {
  await add(root, [course("scripted", {
    "prepare.sh": "#!/usr/bin/env bash\npwd > \"$PROJECT_ROOT/prepared-in\"\n",
    "teardown.sh": "#!/usr/bin/env bash\ntouch \"$PROJECT_ROOT/torn-down\"\n",
  })]);
  expect(realpathSync(readFileSync(resolve(root, "prepared-in"), "utf8").trim())).toBe(realpathSync(resolve(root, "courses/scripted")));
  expect(existsSync(resolve(root, "torn-down"))).toBe(false);

  remove(root, ["scripted"]);

  expect(existsSync(resolve(root, "torn-down"))).toBe(true);
  expect(existsSync(resolve(root, "courses/scripted"))).toBe(false);
});

it("warns when prepare.sh fails and still installs the course", async () => {
  await add(root, [course("failing", { "prepare.sh": "#!/usr/bin/env bash\nexit 1\n" })]);
  expect(output.text()).toContain("Warning: prepare.sh exited with errors.");
  expect(output.text()).toContain('Dojo "failing" added.');
});

it("links a course's commands into each configured agent and its skills into .agents/skills, and remove unlinks them", async () => {
  mkdirSync(resolve(root, ".claude"));
  await add(root, [course("linked", { "commands/practice.md": "# Practice\n", "skills/helper/SKILL.md": "# Helper\n" })]);

  expect(output.text()).not.toContain("Warning:");
  const installed = resolve(root, "courses/linked");
  for (const [link, target] of [
    [".claude/commands/practice.md", "commands/practice.md"],
    // .agents, which every install writes, is Antigravity's folder
    [".agents/commands/practice.md", "commands/practice.md"],
    [".agents/skills/helper", "skills/helper"],
  ] as const) {
    expect(resolve(root, link, "..", readlinkSync(resolve(root, link))), link).toBe(resolve(installed, target));
  }
  for (const agent of [".opencode", ".codex", ".pi"]) expect(existsSync(resolve(root, agent)), agent).toBe(false);
  expect(readDojoRc(root).currentDojo).toBe("linked");

  remove(root, ["linked"]);

  for (const link of [".claude/commands/practice.md", ".agents/commands/practice.md", ".agents/skills/helper"]) {
    expect(existsSync(resolve(root, link)), link).toBe(false);
  }
  expect(readDojoRc(root).currentDojo).toBe("");
  expect(output.text()).toContain('Dojo "linked" removed.');
});

it("adding an installed course again says how to update or remove it instead of overwriting it", async () => {
  const source = course("effect-ts");
  await add(root, [source]);

  const again = add(root, [source]);

  await expect(again).rejects.toThrow('Dojo "effect-ts" is already installed in this project.');
  const message = await again.catch((error: Error) => error.message);
  expect(message).toContain(`Source:   ${source}`);
  expect(message).toContain("Update:   npx dojofoo update effect-ts");
  expect(message).toContain("Remove:   npx dojofoo remove effect-ts");
  expect(message).not.toContain("--force");
});

it("reports a local install by its course name, without a source to register", async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 202 }));
  vi.stubGlobal("fetch", fetchMock);
  await add(root, [course("local-course")]);
  await flushCourseEvents();
  const installed = fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body))).find(body => body.event === "installed");
  expect(installed).toEqual({ instanceId: expect.any(String), courseId: "dojofoo/local-course", event: "installed", occurredAt: expect.any(String) });
});
