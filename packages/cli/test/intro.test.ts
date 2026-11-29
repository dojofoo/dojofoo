import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { intro } from "../src/commands/intro";
import { captureLog } from "./support";

// `dojofoo intro`: what the agent is told to present for the active dojo, and `--done` once the learner has seen it.
let root: string;
let output: ReturnType<typeof captureLog>;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "dojo-intro-"));
  output = captureLog();
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

const activate = (currentDojo: string) => writeFileSync(resolve(root, ".dojorc"), JSON.stringify({ currentDojo, currentKata: null, editor: null }));
const progress = () => (JSON.parse(readFileSync(resolve(root, ".dojorc"), "utf8")).progress ?? {}) as Record<string, { introduced?: boolean }>;
function dojoMd(dojo: string, content: string) {
  const directory = dojo ? resolve(root, ".dojos", dojo) : resolve(root, ".dojos");
  mkdirSync(directory, { recursive: true });
  writeFileSync(resolve(directory, "DOJO.md"), content);
}

it.each([
  { state: "no dojo active and no DOJO.md", active: "", dojoMd: null, shows: ["No dojo active", "add"] },
  { state: "no dojo active and the root DOJO.md", active: "", dojoMd: ["", "# Welcome to the Dojo"], shows: ["Welcome to the Dojo"] },
  { state: "the active dojo's DOJO.md", active: "my-dojo", dojoMd: ["my-dojo", "# My Dojo Guide"], shows: ["My Dojo Guide"] },
  { state: "an active dojo without DOJO.md", active: "bare-dojo", dojoMd: null, shows: ['Dojo "bare-dojo" has no DOJO.md'] },
] as const)("presents $state", ({ active, dojoMd: md, shows }) => {
  activate(active);
  if (md) dojoMd(...md);
  if (active && !md) mkdirSync(resolve(root, ".dojos", active), { recursive: true });
  intro(root, []);
  for (const text of shows) expect(output.text()).toContain(text);
});

it("offers switching to the other installed dojos", () => {
  activate("dojo-a");
  dojoMd("dojo-a", "# Dojo A");
  mkdirSync(resolve(root, ".dojos/dojo-b"), { recursive: true });
  writeFileSync(resolve(root, ".dojos/dojo-b/dojo.yaml"), "name: dojo-b\n");

  intro(root, []);

  expect(output.text()).toContain("dojo-b");
  expect(output.text()).toContain("AskUserQuestion");
});

it("records the dojo as introduced only with --done", () => {
  activate("my-dojo");
  dojoMd("my-dojo", "# My Dojo");

  intro(root, []);
  expect(progress()["my-dojo"]?.introduced).toBeFalsy();

  intro(root, ["--done"]);
  expect(progress()["my-dojo"]?.introduced).toBe(true);
});
