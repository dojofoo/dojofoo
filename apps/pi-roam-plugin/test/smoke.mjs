import assert from "node:assert/strict";
import { resolve } from "node:path";
import test from "node:test";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import { owner, testServer } from "@earendil-works/pi-roam/v1/testing";
import { Library } from "../plugin.ts";

// The package test supplies an isolated running Dojo with both bundled courses installed.
test("Roam and standalone Dojo resume each other's lesson", { timeout: 30_000 }, async () => {
  const base = process.env.DOJO_SMOKE_URL;
  assert.ok(base && process.env.DOJOFOO_HOME, "Run pnpm --filter dojofoo test:package");
  let server = await testServer({ plugins: [process.env.ROAM_PLUGIN || resolve(import.meta.dirname, "..")] }, ctx);
  try {
    const person = await owner(server, ctx);
    const client = await server.client(person, ctx);
    let run, session;
    try {
      const library = await client.get(Library, {}, ctx);
      assert.equal(await library.open({ start: false }, ctx), base);
      async function roam(path, method = "GET") {
        const reply = await library.request({ method, path, body: method === "GET" ? "" : "{}" }, ctx);
        assert.equal(reply.status, 200, method + " " + path);
        return JSON.parse(reply.body);
      }

      const id = "how-to-use-dojofoo";
      const course = await roam("/api/control/courses/" + id);
      run = course.runId;
      session = await library.mentor({ run, lesson: "" }, ctx);
      const path = "/api/workspaces/" + course.workspaceId + "/courses/" + id + "/interactive";
      const material = await roam(path);
      assert.equal(material.dojo, id);
      const [chapter] = material.structure.course.children;
      const [lesson] = chapter.children;
      const select = section => path + "/sections/" + encodeURIComponent(section.id);
      await roam(select(chapter), "PUT");
      const resumed = await fetch(base + path);
      assert.equal((await resumed.json()).structure.current.id, chapter.id);
      const moved = await fetch(base + select(lesson), {
        method: "PUT", headers: { "content-type": "application/json" }, body: "{}",
      });
      assert.equal(moved.status, 200);
      assert.equal((await roam(path)).lessonId, lesson.id);
    } finally { await client.close(ctx); }

    server = await server.restart(ctx);
    const returning = await server.client(person, ctx);
    try {
      const library = await returning.get(Library, {}, ctx);
      assert.equal(await library.mentor({ run, lesson: "" }, ctx), session,
        "Reopening an interactive course after a Roam restart should resume its Sensei chat");
    } finally { await returning.close(ctx); }
  } finally { await server.close(ctx); }
});
