import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import test from "node:test";
import { BACKGROUND_CONTEXT as ctx, Workspace } from "@earendil-works/pi-roam/v1";
import { owner, testServer } from "@earendil-works/pi-roam/v1/testing";
import { CourseLink, Library } from "../own.ts";

// The package test supplies an isolated running Dojo with both bundled courses installed.
test("Roam and standalone Dojo resume each other's lesson", { timeout: 30_000 }, async t => {
  const base = process.env.DOJO_SMOKE_URL;
  assert.ok(base && process.env.DOJOFOO_HOME, "Run pnpm --filter dojofoo test:package");
  const current = process.env.ROAM_PLUGIN || resolve(import.meta.dirname, "..");
  const previous = process.env.ROAM_UPGRADE_FROM;
  const plugin = previous ? mkdtempSync(resolve(tmpdir(), "dojo-upgrade-")) : current;
  if (previous) {
    t.after(() => rmSync(plugin, { recursive: true, force: true }));
    cpSync(previous, plugin, { recursive: true });
  }
  let server = await testServer({ plugins: [plugin] }, ctx);
  try {
    const person = await owner(server, ctx);
    const client = await server.client(person, ctx);
    let run, session, path, lessonId;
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
      path = "/api/workspaces/" + course.workspaceId + "/courses/" + id + "/interactive";
      const material = await roam(path);
      assert.equal(material.dojo, id);
      const [chapter] = material.structure.course.children;
      const [lesson] = chapter.children;
      lessonId = lesson.id;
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

    // Keep Pi's database and Dojo's course, replacing only the installed plugin.
    if (previous) {
      rmSync(plugin, { recursive: true });
      cpSync(current, plugin, { recursive: true, filter: file => !file.endsWith("/node_modules") });
    }
    server = await server.restart(ctx);
    const returning = await server.client(person, ctx);
    try {
      const library = await returning.get(Library, {}, ctx);
      assert.equal(await library.open({ start: false }, ctx), base);
      const link = await returning.get(CourseLink, { session }, ctx);
      assert.equal(await link.path({}, ctx), "/learn/" + run);
      const info = async workspace => (await returning.get(Workspace, { workspace }, ctx)).info.value;
      const chat = await info(session);
      assert.ok(chat.private);
      const course = await info(chat.parent);
      const courses = await info(course.parent);
      assert.equal(courses.name, "Courses");
      const resumed = await library.request({ method: "GET", path, body: "" }, ctx);
      assert.equal(JSON.parse(resumed.body).lessonId, lessonId);
      for (const [method, path] of [
        ["GET", "/api/control/launch-token"], ["GET", "/api/local/setup"],
        ["DELETE", "/api/control/learning-sessions/" + run], ["GET", base + "/api/control/courses"],
        ["GET", "/api/control/learning-sessions/" + run + "/sensei"],
      ]) {
        await assert.rejects(library.request({ method, path, body: "" }, ctx), /Unsupported course request/);
      }
      assert.equal(await library.mentor({ run, lesson: "" }, ctx), session,
        "Reopening an interactive course after a Roam restart should resume its Sensei chat");
    } finally { await returning.close(ctx); }
  } finally { await server.close(ctx); }
});
