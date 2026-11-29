import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { test } from "node:test";

test("the packed package preserves every pinned Eve public entry point", async () => {
  const ownUrl = import.meta.resolve("@dojofoo/harness/package.json");
  const own = JSON.parse(await readFile(new URL(ownUrl), "utf8"));
  const eve = JSON.parse(await readFile(new URL(import.meta.resolve("@dojofoo/harness/eve/package.json")), "utf8"));
  async function checkTargets(value) {
    if (typeof value === "string") {
      assert.ok(value.startsWith("./"));
      await access(new URL(value, ownUrl));
    } else if (value) {
      for (const target of Object.values(value)) await checkTargets(target);
    }
  }
  for (const key of Object.keys(eve.exports)) {
    assert.ok(Object.hasOwn(own.exports, key), `Missing Eve public entry point: ${key}`);
    await checkTargets(own.exports[key]);
    const upstream = eve.exports[key];
    // Eve also publishes type-only modules; preserve that boundary rather than
    // inventing runtime exports for them.
    if (typeof upstream === "string" || upstream.import || upstream.default) {
      assert.ok(import.meta.resolve(`@dojofoo/harness${key === "." ? "" : key.slice(1)}`));
    }
  }
});

for (const [path, names] of Object.entries({
  server: ["createDevelopmentServer", "sessions", "startProductionServer"],
  evals: ["EveEvalTurnFailedError", "defineEval", "defineEvalConfig", "mockModel"],
  skills: ["defineDynamic", "defineSkill"],
  context: ["defineState"],
  hooks: ["defineHook"],
  "tools/bash": ["bash", "default"],
  "tools/ask_question": ["askQuestion", "default"],
  "sandbox/provider": ["SANDBOX_AGENT_ENV", "SandboxSessionGoneError", "SandboxTemplateNotProvisionedError", "defineSandboxProvider"],
  "tools/agent": ["agent", "agentWithModel", "default"],
})) {
  test(`public authoring API /${path} loads its exports without a separate Eve install`, async () => {
    const api = await import(`@dojofoo/harness/${path}`);
    assert.deepEqual(Object.keys(api).sort(), [...names].sort());
    for (const name of names) assert.notEqual(api[name], undefined, name);
  });
}
