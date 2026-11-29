import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, expect, it, vi } from "vitest";
import materialEval from "../authoring/evals/local-material.eval";
import { judgeMaterial } from "../authoring/evals/local-judges";
import { readMaterial } from "../authoring/evals/material";

vi.mock("../authoring/evals/local-judges", () => ({ judgeMaterial: vi.fn() }));
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

// Like Eve's gate: evaluate the eval's assertion and stop the run, naming it, when it fails
async function gate(actual: unknown, assertion: { name: string; evaluate(value: unknown): number | { score: number } | Promise<number | { score: number }> }) {
  const result = await assertion.evaluate(actual);
  if ((typeof result === "number" ? result : result.score) < 1) throw new Error(`Gate failed: ${assertion.name}`);
}

it("captures course material without following root or lesson symlinks", async () => {
  const root = await mkdtemp(join(tmpdir(), "kyoshi-material-"));
  try {
    await mkdir(join(root, "src"));
    await writeFile(join(root, "outside.md"), "Not course material");
    await writeFile(join(root, "src/SENSEI.md"), "Teach this");
    await symlink(join(root, "outside.md"), join(root, "DOJO.md"));
    await symlink(join(root, "outside.md"), join(root, "src/linked.md"));
    expect(await readMaterial(root)).toEqual({ "src/SENSEI.md": "Teach this" });
    await mkdir(join(root, "other"));
    await symlink(join(root, "src"), join(root, "other/src"));
    expect(await readMaterial(join(root, "other"))).toEqual({});
  } finally { await rm(root, { recursive: true, force: true }); }
});

it.each(["failed", "waiting"])("never spends judge calls when the author is %s", async (status) => {
  const root = await mkdtemp(join(tmpdir(), "kyoshi-failed-author-"));
  try {
    await mkdir(join(root, ".dojo"));
    vi.stubEnv("DOJOFOO_EVAL_WORKSPACE", root);
    vi.stubEnv("DOJOFOO_EVAL_LOCAL_JUDGES", "1");
    const context = {
      send: vi.fn(async () => ({ status, events: [], expectOk() { if (status === "failed") throw new Error("Author 401"); } })),
      succeeded: vi.fn(),
      require: gate,
    };
    await expect(materialEval.test(context as unknown as Parameters<typeof materialEval.test>[0]))
      .rejects.toThrow(status === "failed" ? "Author 401" : "Gate failed: satisfies(authoring must finish before paid grading)");
    expect(judgeMaterial).not.toHaveBeenCalled();
  } finally { await rm(root, { recursive: true, force: true }); }
});

it("grades a completed turn even when the conversation waits for the next user", async () => {
  const root = await mkdtemp(join(tmpdir(), "kyoshi-completed-author-"));
  try {
    await mkdir(join(root, ".dojo"));
    await mkdir(join(root, "src"));
    vi.stubEnv("DOJOFOO_EVAL_WORKSPACE", root);
    vi.stubEnv("DOJOFOO_EVAL_LOCAL_JUDGES", "1");
    vi.mocked(judgeMaterial).mockResolvedValue([]);
    const context = {
      send: vi.fn(async () => ({ status: "waiting", events: [{ type: "turn.settled", data: { outcome: "completed" } }], expectOk() {} })),
      succeeded: vi.fn(),
      require: gate,
    };
    await materialEval.test(context as unknown as Parameters<typeof materialEval.test>[0]);
    expect(judgeMaterial).toHaveBeenCalledOnce();
    expect(JSON.parse(await readFile(join(root, ".dojo/judge-results.json"), "utf8"))).toMatchObject({ results: [] });
  } finally { await rm(root, { recursive: true, force: true }); }
});
