import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { kata } from "../src/commands/kata";
import { flushCourseEvents, resetCourseEventsForTest } from "../src/telemetry";
import { captureLog, outsideAnyAgent } from "./support";

// The course lifecycle events a command reports. The metrics service is the boundary (fetch); like the CLI's entry point
// after every command, a test sends the queued events with flushCourseEvents.
let root: string;
beforeEach(() => {
  vi.stubEnv("DO_NOT_TRACK", "");
  vi.stubEnv("DOJO_TELEMETRY_DISABLED", "");
  root = mkdtempSync(join(tmpdir(), "dojo-telemetry-"));
  vi.stubEnv("DOJOFOO_HOME", resolve(root, ".dojofoo-home"));
  outsideAnyAgent();
  captureLog();
  writeFileSync(resolve(root, ".dojorc"), JSON.stringify({ currentDojo: "effect-ts", currentKata: null, editor: null }));
  const lesson = resolve(root, ".dojos/effect-ts/katas/001-basics");
  mkdirSync(lesson, { recursive: true });
  writeFileSync(resolve(root, ".dojos/effect-ts/dojo.json"), JSON.stringify({
    name: "@dojofoo/effect-ts",
    version: "1.0.0",
    description: "test",
    runner: { adapter: "exit-code" },
    test: "true",
    katas: [{ name: "001-basics", template: "katas/001-basics/solution.ts" }],
  }));
  writeFileSync(resolve(lesson, "solution.ts"), "export const answer = 42;\n");
});
afterEach(() => {
  resetCourseEventsForTest();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

it("reports a kata's start, completion and the course's finish under one stable project instance, and nothing else", async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 202 }));
  vi.stubGlobal("fetch", fetchMock);
  // Without DOJO_API_URL, the stable Vercel API while the custom domain DNS is unavailable
  vi.stubEnv("DOJO_API_URL", "");

  kata(root, ["--start"]);
  kata(root, ["--check", "--reporter=json"]);
  await flushCourseEvents();

  const { instanceId } = JSON.parse(readFileSync(resolve(root, ".dojo/instance.json"), "utf8"));
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(Array(3).fill("https://dojofoo.vercel.app/api/v1/events"));
  expect(fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)))).toEqual(["started", "kata_completed", "finished"].map(event => ({
    instanceId,
    courseId: "dojofoo/effect-ts",
    event,
    kata: "001-basics",
    occurredAt: expect.any(String),
  })));
});

it.each(["1", "true"])("keeps private local state but sends no events with DO_NOT_TRACK=%s", async value => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("DO_NOT_TRACK", value);

  kata(root, ["--start"]);
  await flushCourseEvents();

  expect(fetchMock).not.toHaveBeenCalled();
  expect(existsSync(resolve(root, ".dojo/instance.json"))).toBe(true);
  expect(existsSync(resolve(root, ".dojofoo-home/dojofoo.db"))).toBe(true);
});

it("does not fail the command when the metrics service is unavailable, and doesn't keep the event for a retry", async () => {
  const fetchMock = vi.fn().mockRejectedValue(new Error("offline"));
  vi.stubGlobal("fetch", fetchMock);

  kata(root, ["--start"]);
  await expect(flushCourseEvents()).resolves.toBeUndefined();

  expect(fetchMock).toHaveBeenCalledTimes(1);
  // A lifecycle event is best effort: unlike a registration it isn't kept for a retry
  expect(existsSync(resolve(root, ".dojo/registration-outbox.json"))).toBe(false);
  vi.stubEnv("DOJO_PROJECT_ROOT", root);
  await flushCourseEvents();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
