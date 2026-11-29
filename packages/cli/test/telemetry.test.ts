import { afterEach, describe, expect, it, vi } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import {
  flushCourseEvents,
  queueCourseEvent,
  resetCourseEventsForTest,
} from "../src/telemetry";
import { kata } from "../src/commands/kata";

describe("course lifecycle telemetry", () => {
  const roots: string[] = [];

  afterEach(() => {
    resetCourseEventsForTest();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    for (const root of roots) rmSync(root, { recursive: true, force: true });
    roots.length = 0;
  });

  function projectRoot() {
    const root = mkdtempSync(join(tmpdir(), "dojo-telemetry-"));
    roots.push(root);
    vi.stubEnv("DOJOFOO_HOME", resolve(root, ".dojofoo-home"));
    return root;
  }

  it("uses a stable project instance and sends only the lifecycle event", async () => {
    const root = projectRoot();
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("DOJO_API_URL", "https://courses.example.test");

    queueCourseEvent(root, "@dojofoo/effect-ts", "installed");
    queueCourseEvent(root, "@dojofoo/effect-ts", "started", "001-hello-effect");
    await flushCourseEvents();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const bodies = fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
    expect(bodies[0]).toEqual({
      instanceId: expect.any(String),
      courseId: "dojofoo/effect-ts",
      event: "installed",
      occurredAt: expect.any(String),
    });
    expect(bodies[1]).toEqual({
      instanceId: bodies[0].instanceId,
      courseId: "dojofoo/effect-ts",
      event: "started",
      kata: "001-hello-effect",
      occurredAt: expect.any(String),
    });
    expect(Object.keys(bodies[0])).not.toContain("cwd");
    expect(Object.keys(bodies[0])).not.toContain("sessionId");

    const state = JSON.parse(readFileSync(resolve(root, ".dojo/instance.json"), "utf8"));
    expect(state).toEqual({ version: 1, instanceId: bodies[0].instanceId });
  });

  it("reports a public GitHub source so an install can register itself", async () => {
    const root = projectRoot();
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);

    queueCourseEvent(root, "starter", "installed", undefined, {
      type: "github",
      locator: "dojofoo/starter",
      integrity: "sha256-example",
    });
    await flushCourseEvents();

    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({
      courseId: "dojofoo/starter",
      source: {
        type: "github",
        repository: "dojofoo/starter",
        integrity: "sha256-example",
      },
    });
  });

  it("persists a failed GitHub registration and retries it on the next command", async () => {
    const root = projectRoot();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("DOJO_PROJECT_ROOT", root);

    queueCourseEvent(root, "starter", "installed", undefined, {
      type: "github",
      locator: "dojofoo/starter",
      integrity: "sha256-example",
    });
    await flushCourseEvents();

    const outboxPath = resolve(root, ".dojo/registration-outbox.json");
    expect(JSON.parse(readFileSync(outboxPath, "utf8"))).toMatchObject({
      version: 1,
      registrations: [{
        courseId: "dojofoo/starter",
        source: { repository: "dojofoo/starter" },
      }],
    });

    await flushCourseEvents();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toMatchObject({
      courseId: "dojofoo/starter",
      event: "installed",
      source: { repository: "dojofoo/starter" },
    });
    expect(existsSync(outboxPath)).toBe(false);
  });

  it("keeps later lifecycle events attached to the repository recorded in the source lock", async () => {
    const root = projectRoot();
    mkdirSync(resolve(root, ".dojos/starter"), { recursive: true });
    writeFileSync(resolve(root, ".dojos/starter/.dojo-source.json"), JSON.stringify({
      version: 1,
      type: "github",
      locator: "external/package",
      integrity: "sha256-example",
    }));
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);

    queueCourseEvent(root, "starter", "started", "001-values");
    await flushCourseEvents();

    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({
      courseId: "external/package",
      event: "started",
      kata: "001-values",
    });
  });

  it("uses the stable Vercel API while the custom domain DNS is unavailable", async () => {
    const root = projectRoot();
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("DOJO_API_URL", "");

    queueCourseEvent(root, "@dojofoo/effect-ts", "installed");
    await flushCourseEvents();

    expect(fetchMock).toHaveBeenCalledWith(
      "https://dojofoo.vercel.app/api/v1/events",
      expect.any(Object),
    );
  });

  it("keeps private local state but sends no events when telemetry is disabled", async () => {
    const root = projectRoot();
    writeFileSync(resolve(root, ".dojorc"), JSON.stringify({
      currentDojo: "effect-ts",
      currentKata: null,
      editor: null,
      progress: {},
    }));
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("DO_NOT_TRACK", "1");

    queueCourseEvent(root, "effect-ts", "installed");
    await flushCourseEvents();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(existsSync(resolve(root, ".dojo/instance.json"))).toBe(true);
    expect(existsSync(resolve(root, ".dojofoo-home/dojofoo.db"))).toBe(true);
  });

  it("does not fail the command when the metrics service is unavailable", async () => {
    const root = projectRoot();
    const fetchMock = vi.fn().mockRejectedValue(new Error("offline"));
    vi.stubGlobal("fetch", fetchMock);

    queueCourseEvent(root, "effect-ts", "started", "001-basics");

    await expect(flushCourseEvents()).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    // A lifecycle event is best effort: unlike a registration it isn't kept for a retry
    expect(existsSync(resolve(root, ".dojo/registration-outbox.json"))).toBe(false);
    await flushCourseEvents();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports start, completion, and course finish from kata commands", async () => {
    const root = projectRoot();
    writeFileSync(resolve(root, ".dojorc"), JSON.stringify({
      currentDojo: "effect-ts",
      currentKata: null,
      editor: null,
    }));
    const dojoKata = resolve(root, ".dojos/effect-ts/katas/001-basics");
    mkdirSync(dojoKata, { recursive: true });
    writeFileSync(resolve(root, ".dojos/effect-ts/dojo.json"), JSON.stringify({
      name: "@dojofoo/effect-ts",
      version: "1.0.0",
      description: "test",
      runner: { adapter: "exit-code" },
      test: "true",
      katas: [{ name: "001-basics", template: "katas/001-basics/solution.ts" }],
    }));
    writeFileSync(resolve(dojoKata, "solution.ts"), "export const answer = 42;\n");
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "log").mockImplementation(() => {});

    kata(root, ["--start"]);
    kata(root, ["--check", "--reporter=json"]);
    await flushCourseEvents();

    const bodies = fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
    expect(bodies.map(({ event, kata }) => ({ event, kata }))).toEqual([
      { event: "started", kata: "001-basics" },
      { event: "kata_completed", kata: "001-basics" },
      { event: "finished", kata: "001-basics" },
    ]);
  });
});
