import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import { owner, person, testServer } from "@earendil-works/pi-roam/v1/testing";
import { Library, Material } from "../plugin.ts";

test("only the Pi owner can open Dojo and only the session worker can read material", async t => {
  const home = mkdtempSync(join(tmpdir(), "dojo-access-"));
  const previous = process.env.DOJOFOO_HOME;
  process.env.DOJOFOO_HOME = home;
  t.after(() => {
    if (previous === undefined) delete process.env.DOJOFOO_HOME;
    else process.env.DOJOFOO_HOME = previous;
    rmSync(home, { force: true, recursive: true });
  });
  const server = await testServer({ plugins: [process.env.ROAM_PLUGIN || resolve(import.meta.dirname, "..")] }, ctx);
  try {
    const user = await owner(server, ctx);
    for (const principal of [user, await person(server, { name: "Learner" }, ctx)]) {
      const client = await server.client(principal, ctx);
      try {
        await assert.rejects(client.get(Material, {}, ctx), { code: "forbidden" });
        if (principal !== user) {
          await assert.rejects(client.get(Library, {}, ctx), { code: "forbidden" });
          continue;
        }
        const library = await client.get(Library, {}, ctx);
        assert.equal(await library.open({ start: false }, ctx), "");
        await assert.rejects(library.mentor({ run: "draft:missing", lesson: "" }, ctx), /Invalid course run/);
        await assert.rejects(library.request({ method: "GET", path: "/api/control/launch-token", body: "" }, ctx), /Unsupported course request/);
      } finally { await client.close(ctx); }
    }
  } finally { await server.close(ctx); }
});
