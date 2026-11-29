import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import type { EvaluationReport } from "@dojofoo/agents/evaluation/run";
import { withAllowance } from "./allowance";

const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "dojo-allowance-")); roots.push(root);
  const report: EvaluationReport = { version: 1, directory: "/evidence", materialHash: "hash", lessonIds: ["first"], status: "teaching-failed", stage: "teaching", startedAt: "start", completedAt: "end" };
  const run = vi.fn(async (_signal: AbortSignal) => report);
  const evaluate = (callId: string, lessonIds = ["first"]) => withAllowance(root, lessonIds, callId, run, AbortSignal.timeout(5000));
  return { root, run, evaluate };
}

// The routes reach the allowance one run per draft at a time (evaluations.test.ts pins replay, the three attempts, the crash receipt).
// Only the claim's atomicity is left here: two processes (UI servers on different DOJOFOO_HOMEs) evaluating one draft folder at once.
it("consumes one attempt when the same call is delivered concurrently", async () => {
  const f = fixture();
  const results = await Promise.allSettled([f.evaluate("same"), f.evaluate("same"), f.evaluate("same")]);
  expect(results.filter(result => result.status === "fulfilled")).not.toHaveLength(0);
  expect(f.run).toHaveBeenCalledOnce();
  expect((await f.evaluate("next")).attempt).toBe(2);
  for (const result of results) {
    if (result.status === "rejected") expect(result.reason.message).toContain("already started");
  }
});
