import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import teaching from "../authoring/evals/teaching.eval";

const roots: string[] = [];
afterEach(async () => {
  vi.unstubAllEnvs();
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function temporary(prefix: string) {
  const root = await mkdtemp(join(tmpdir(), prefix));
  roots.push(root);
  return root;
}

/** The teaching eval over `root`, Kyoshi writing the lesson's SENSEI.md each turn (unless `authors` is false); the judges are recorded, not run. */
async function runTeaching(root: string, { authors = true } = {}) {
  vi.stubEnv("DOJOFOO_EVAL_WORKSPACE", root);
  let turns = 0;
  const gate = vi.fn();
  const judge = vi.fn((_criteria: string, _options: unknown) => ({ label: () => ({ gate }) }));
  const writeTurn = async () => {
    turns += 1;
    if (authors) await mkdir(join(root, "src/001-example"), { recursive: true });
    if (authors) await writeFile(join(root, "src/001-example/SENSEI.md"), turns === 1 ? "Before" : "Revised");
    return {
      events: [{ type: "content.completed", data: { kind: "text", phase: "reply", value: `Actual turn ${turns}` } }],
      session: { send: followUp },
      expectOk() { return this; },
    };
  };
  const followUp = vi.fn(writeTurn);
  const context = { send: vi.fn(writeTurn), succeeded: vi.fn(), check: vi.fn(), judge };
  const run = teaching.test(context as unknown as Parameters<typeof teaching.test>[0]);
  return { run, context, followUp, judge, gate };
}

it("refuses to run outside an isolated workspace, before any paid author call", async () => {
  vi.stubEnv("DOJOFOO_EVAL_WORKSPACE", "");
  const send = vi.fn();
  await expect(teaching.test({ send, succeeded: vi.fn(), check: vi.fn(), judge: vi.fn() } as unknown as Parameters<typeof teaching.test>[0]))
    .rejects.toThrow("Use pnpm eval:authoring --live to create an isolated workspace.");
  expect(send).not.toHaveBeenCalled();
});

it("judges file snapshots before and after revision, not just the final response", async () => {
  const root = await temporary("kyoshi-eval-flow-");
  await writeFile(join(root, "dojo.yaml"), "name: Test\nmode: katas\nkatas: []\n");
  const { run, context, followUp, judge, gate } = await runTeaching(root);
  await run;
  expect(context.send).toHaveBeenCalledTimes(1);
  expect(followUp).toHaveBeenCalledTimes(1);
  expect(judge).toHaveBeenCalledTimes(3);
  expect(judge.mock.calls[0]?.[1]).toMatchObject({ on: { files: { "src/001-example/SENSEI.md": "Before" } } });
  expect(judge.mock.calls[2]?.[1]).toMatchObject({ on: {
    before: { "src/001-example/SENSEI.md": "Before" },
    after: { "src/001-example/SENSEI.md": "Revised" },
  } });
  expect(JSON.stringify(judge.mock.calls[2]?.[1])).toContain("Actual turn 1");
  expect(JSON.stringify(judge.mock.calls[2]?.[1])).toContain("Actual turn 2");
  expect(gate.mock.calls).toEqual([[0.8], [0.8], [0.8]]);
});

// What the judges see is the authored evidence on disk: never dependencies, runtime folders, or anything behind a link
it.each([
  ["dependencies, runtime folders and links inside the course", async (root: string) => {
    await writeFile(join(root, "outside.md"), "Not course material");
    await symlink(join(root, "outside.md"), join(root, "DOJO.md"));
    await mkdir(join(root, "src/001-example/node_modules"), { recursive: true });
    await mkdir(join(root, "src/.runtime"));
    await writeFile(join(root, "src/001-example/node_modules/private.ts"), "exclude");
    await writeFile(join(root, "src/.runtime/private.ts"), "exclude");
    await symlink(join(root, "outside.md"), join(root, "src/linked.md"));
    await symlink(root, join(root, "src/loop"));
  }, { "dojo.yaml": "mode: katas", "src/001-example/SENSEI.md": "Before" }],
  ["a lesson folder that links elsewhere", async (root: string) => {
    const elsewhere = await temporary("kyoshi-linked-src-");
    await symlink(elsewhere, join(root, "src"));
  }, { "dojo.yaml": "mode: katas" }],
])("judges only authored files, leaving out %s", async (_case, arrange, expected) => {
  const root = await temporary("kyoshi-evidence-");
  await writeFile(join(root, "dojo.yaml"), "mode: katas");
  await arrange(root);
  const { run, judge } = await runTeaching(root);
  await run;
  expect((judge.mock.calls[0]?.[1] as { on: { files: Record<string, string> } }).on.files).toEqual(expected);
});

it("fails on a missing workspace instead of judging empty evidence", async () => {
  const { run, judge } = await runTeaching("/does-not-exist/kyoshi-eval", { authors: false });
  await expect(run).rejects.toThrow("ENOENT");
  expect(judge).not.toHaveBeenCalled();
});
