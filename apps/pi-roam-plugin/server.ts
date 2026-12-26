import kyoshi from "./dist/kyoshi.ts";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { allow, constant, contribute, defineFacet, deny, eq, invalid, method, nullable, obj, PersonId, queries, query, sessionOf, SessionId, str, Workspace } from "@earendil-works/pi-roam/v1";
import { admitOwner, Http, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { Appearance, Avatar, dojo, Library, Material } from "./plugin.ts";

const home = process.env.DOJOFOO_HOME || join(homedir(), ".dojofoo");
function localServer() {
  try {
    const { url, pid } = JSON.parse(readFileSync(join(home, "ui.lock"), "utf8"));
    const origin = typeof url === "string" && /^http:\/\/127\.0\.0\.1:\d+$/.test(url) ? new URL(url).origin : undefined;
    return { origin, pid };
  } catch { /* No local UI running. */ }
}
const localOrigin = () => localServer()?.origin;

async function connected(origin: string) {
  if (localOrigin() !== origin) return false;
  try {
    const response = await fetch(origin + "/api/health", { redirect: "error", signal: AbortSignal.timeout(1500) });
    const health = await response.json();
    return response.ok && health.ok && health.courseHost === 1;
  } catch { return false; }
}

async function startLocal(origin: string) {
  // The CLI can replace an existing daemon when builds differ. An unresponsive
  // or incompatible installation may still have a learner using it.
  const pid = localServer()?.pid;
  if (Number.isSafeInteger(pid) && pid > 0) {
    let active = true;
    try { process.kill(pid, 0); }
    catch (error) { active = (error as NodeJS.ErrnoException).code !== "ESRCH"; }
    if (active) throw invalid("args", "Dojo is already running. Wait for it to respond or restart it with a compatible version.");
  }
  // No executable, path, source or command line comes from the page.
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const runtime = join(home, "runtime", "node_modules", "dojofoo", "dist", "index.js");
  const bin = join(homedir(), ".local", "bin", "dojofoo");
  const entry = process.env.DOJO_CLI || (existsSync(runtime) ? runtime : undefined);
  const command = entry ? [process.execPath, entry] : [existsSync(bin) ? bin : "dojofoo"];
  try {
    await promisify(execFile)(command[0]!, [...command.slice(1), "ui", "--no-open", "--background", "--no-portless", "--port", new URL(origin).port], {
      cwd: home, env: { ...process.env, HOST: "127.0.0.1" }, timeout: 10000,
    });
  } catch (error) {
    if (await connected(origin)) return origin;
    throw invalid("args", (error as NodeJS.ErrnoException).code === "ENOENT"
      ? "Install dojofoo on the Roam machine or set DOJO_CLI to its JavaScript entry."
      : "Dojo failed to start. Check the CLI and port " + new URL(origin).port + ".");
  }
  for (let attempt = 0; attempt < 30; attempt++) {
    await delay(200);
    if (await connected(origin)) return origin;
  }
  throw invalid("args", "Could not start Dojo. Check the CLI and the local UI port.");
}

const key = { person: PersonId, run: str() };
const Sessions = dojo.table("sessions", {
  version: 1, columns: { ...key, session: SessionId }, key: ["person", "run"],
});
const Courses = dojo.table("courses", {
  version: 1, columns: { session: SessionId, run: str() }, key: ["session"],
});
const Store = dojo.local("store", {
  version: 1, params: {}, members: {
    find: method(obj(key), nullable(SessionId)),
    courses: queries(obj({ run: str() }), { bySession: obj({ session: SessionId }) }),
    bind: method(obj({ ...key, session: SessionId })),
  },
});

export default defineFacet((host, facet) => {
  facet.contribute(Preferences, [Avatar, Appearance]);
  const origin = localOrigin() ?? "http://127.0.0.1:4567";
  let starting: Promise<string> | undefined;
  contribute(host, dojo.id("frames"), self => {
    self.contribute(Http, { csp: { "frame-src": [origin], "img-src": [origin], "media-src": [origin + "/api/interactive/asset"] }, routes: {
      [`GET ${dojo.route("figure")}/:query`]: {
        async handler(request, ctx) {
          const library = await ctx.get(Library, {});
          const image = await library.request({ method: "GET", path: "/api/interactive/asset?" + request.params.query, body: "" }, ctx);
          if (image.status !== 200 || !image.type.startsWith("image/svg+xml")) return { kind: "error", status: 404 };
          const data = new TextEncoder().encode(image.body);
          return { kind: "bytes", mime: "image/svg+xml", inline: true, size: data.length,
            headers: { "content-security-policy": "sandbox; default-src 'none'" },
            read: async (start, length) => data.subarray(start, start + length) };
        },
      },
    } });
  });
  async function read(path: string, token?: string) {
    if (localOrigin() !== origin) throw invalid("args", "Dojo is offline.");
    const response = await fetch(origin + "/api/control/" + path, {
      headers: token ? { "x-dojofoo-launch-token": token } : {},
      redirect: "error", signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) throw invalid("args", "Course unavailable. Check your Dojo installation.");
    return response.json();
  }
  async function draft(id: string) {
    const drafts: { workspaceId: string; name: string }[] = await read("authoring");
    const selected = drafts.find(row => row.workspaceId === id);
    if (!selected) throw invalid("args", "This draft is unavailable.");
    return selected;
  }

  // The worker never chooses a workspace, URL or filesystem path outside the editor's file list.
  async function draftMaterial(id: string, file?: string) {
    const selected = await draft(id);
    async function get(path: string) {
      const response = await fetch(origin + "/api/authoring/" + path + "?workspace=" + encodeURIComponent(id),
        { redirect: "error", signal: AbortSignal.timeout(6000) });
      if (!response.ok) throw invalid("args", "Draft unavailable.");
      return response.json();
    }
    const model = await get("draft");
    const files: string[] = [model, ...model.chapters ?? [], ...model.lessons]
      .flatMap(item => (item === model ? item.rootFiles : item.files) ?? [])
      .map(item => item.path)
      .filter(path => typeof path === "string" && !path.includes("\\") && path.split("/").every((part: string) => part && !part.startsWith(".")));
    if (file && !files.includes(file)) throw invalid("args", "Choose a file listed in this draft.");
    const context = file ? await get("files/" + file.split("/").map(encodeURIComponent).join("/")) : { name: selected.name, files };
    return { authoring: true, instructions: kyoshi, context: JSON.stringify(context) };
  }

  host.serve(Store, (_params, self) => {
    const sessions = self.table(Sessions);
    const courses = self.table(Courses);
    return {
      find: (key, ctx) => self.tx(async tx => (await tx.get(sessions, key))?.session ?? null, ctx),
      courses: self.queries(courses, { reads: ["run"], map: ({ run }) => ({ run }) }, {
        bySession: ({ session }: { session: SessionId }) => query(Courses).where(row => eq(row.session, session)),
      }),
      bind: (row, ctx) => self.tx(async tx => {
        tx.put(sessions, row);
        tx.put(courses, { session: row.session, run: row.run });
        return null;
      }, ctx),
    };
  });
  host.serve(Material, (_params, _principal, { session }, self) => {
    const store = self.get(Store, {});
    const here = self.get(Workspace, { workspace: session });
    const binding = self.liveQuery(store.courses.bySession, { session }, { first: 1 });
    function privateRun() {
      const info = here.info.value;
      if (!info.present || !info.private) throw invalid("args", "Dojo requires a private session.");
      const run = binding.value.rows[0]?.run;
      if (!run) throw invalid("args", "This is not a Dojo learning session.");
      return run;
    }
    return {
      bound: self.derive([binding, here.info], ([{ rows }, info]) => rows.length === 1 && info.present && info.private),
      authoring: self.derive([binding], ([{ rows }]) => rows[0]?.run.startsWith("draft:") ?? false),
      kata: self.derive([binding], ([{ rows }]) => rows[0]?.run.includes("?") ?? false),
      async verify() {
        // No model-supplied path, command, file contents or lesson selection.
        const [id, lesson] = privateRun().split("?");
        if (!lesson || lesson === "." || lesson === "..") throw invalid("args", "Select a kata first.");
        const course = await read("learning-sessions/" + id);
        if (course.runId !== id || course.mode !== "katas") throw invalid("args", "This kata is unavailable.");
        const url = origin + "/api/workspaces/" + encodeURIComponent(course.workspaceId) + "/courses/" + encodeURIComponent(course.id) + "/lessons/" + lesson;
        const current = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(6000) });
        const snapshot = current.ok && await current.json();
        if (!snapshot.isCurrent || snapshot.kata !== decodeURIComponent(lesson) || snapshot.dojo !== course.id)
          throw invalid("args", "Only the current kata can be checked.");
        if (localOrigin() !== origin || privateRun() !== id + "?" + lesson) throw invalid("args", "The lesson changed.");
        const result = await fetch(url + "/checks?report=manual", { method: "POST", redirect: "error", signal: AbortSignal.timeout(95000) });
        if (!result.ok) throw invalid("args", "The lesson checks could not run.");
        return JSON.stringify((await result.json()).data.attributes);
      },
      async read({ file }) {
        const run = privateRun();
        if (run.startsWith("draft:")) return draftMaterial(run.slice(6), file);
        const { token } = await read("launch-token");
        const [id, lesson] = run.split("?");
        const material = await read("learning-sessions/" + id + "/sensei" + (lesson ? "?lesson=" + lesson : ""), token);
        // The local host also supports write actions. Roam only shows the practice map.
        const unit = material.context?.lesson;
        if (unit && typeof unit === "object") {
          delete unit.practiceToken;
          if (Array.isArray(unit.availableActions)) unit.availableActions = unit.availableActions.filter((action: string) => action === "practice.map");
        }
        // Kata context already includes the learner's file as numbered source lines.
        const context = typeof material.context === "string" ? material.context : JSON.stringify(material.context);
        return { authoring: false, instructions: material.instructions, context };
      },
    };
  }, { admit: (_, p) => constant(p.kind === "worker" ? allow({ session: p.session }) : deny("Session worker required.")) });

  const opening = new Map<string, Promise<SessionId>>();
  host.serve(Library, (_params, principal, _admitted, self) => {
    const store = self.get(Store, {});
    // The learn page asks for this same descriptor just before mounting Sensei.
    // Hand it over once. Never reuse prompts, files, progress or tool decisions.
    let opened: { runId: string; title: string; mode: string; at: number } | undefined;
    return {
      async mentor({ run: runId, lesson }, ctx) {
        const authoring = runId.startsWith("draft:");
        if (principal.kind !== "person" || !/^(?:draft:)?[a-f0-9-]{36}$/.test(runId) || (authoring && lesson)) throw invalid("args", "Invalid course run.");
        const person = principal.person;
        // Interactive courses share their live run. Each kata has a separate lesson history.
        const run = lesson ? runId + "?" + encodeURIComponent(lesson) : runId;
        const id = person + "/" + run;
        const pending = opening.get(id);
        if (pending) return pending;
        const start = async () => {
          const recent = opened;
          opened = undefined;
          const course = authoring ? { runId, title: (await draft(runId.slice(6))).name }
            : recent?.runId === runId && Date.now() - recent.at < 1500 ? recent : await read("learning-sessions/" + runId);
          if (course.runId !== runId || (course.mode === "interactive" && lesson)) throw invalid("args", "This run is no longer active.");
          const things = await ctx.get(Things, {});
          const session = await store.find({ person, run }, ctx);
          if (session && (await things.archivedOf({ workspaces: [session] }, ctx))[0]?.archived === false) return session;
          const { workspace } = await makeWorkspace(things, SessionWorkspace, {
            workspace: await things.pi({}, ctx), name: [authoring ? "Kyoshi" : "Sensei", course.title, lesson].filter(Boolean).join(" · ").slice(0, 80),
            by: { kind: "person", person }, input: { shared: false },
          }, ctx);
          const created = sessionOf(workspace);
          await store.bind({ person, run, session: created }, ctx);
          return created;
        };
        const result = start().finally(() => opening.delete(id));
        opening.set(id, result);
        return result;
      },
      async figure({ query }, ctx) {
        const caller = ctx.principal;
        if (caller?.kind !== "person" || !caller.signIn) throw invalid("args", "Sign in to see course artwork.");
        const signIns = await ctx.get(SignIns, {});
        const path = dojo.route("figure") + "/" + encodeURIComponent(query);
        return (await signIns.urlToken({ signIn: caller.signIn, path }, ctx)).url;
      },
      async request({ method, path, body }) {
        const url = new URL(path, origin);
        // Only the owner-facing course API, never a general loopback proxy.
        const allowed = /^\/api\/(?:teaching\/preview|local\/setup|interactive\/asset|control\/(?:courses(?:\/[\w.-]+(?:\/update)?)?|authoring(?:\/[a-f0-9-]+)?|starters\/[\w.-]+\/install|learning-sessions\/[a-f0-9-]+)|workspaces\/[a-f0-9-]+\/courses\/[\w.-]+\/(?:interactive|lessons|current)(?:\/[\w.-]+)*)$/;
        const authoring = /^\/api\/authoring\/(?:draft|course|chapters(?:\/[\w.-]+)?|lessons(?:\/[\w.-]+(?:\/trials)?)?|files\/.+|language\/hover)$/.test(url.pathname);
        if (url.origin !== origin || localOrigin() !== origin || !(allowed.test(url.pathname) || authoring) ||
            !["GET", "POST", "PUT", "DELETE", "PATCH"].includes(method)) throw invalid("args", "Unsupported course request.");
        if (authoring) await draft(url.searchParams.get("workspace") ?? "");
        const headers: Record<string, string> = { "content-type": "application/json" };
        if (method === "POST" && url.pathname.endsWith("/update")) headers["x-dojofoo-launch-token"] = (await read("launch-token")).token;
        const response = await fetch(url, { method, headers, body: body || undefined, redirect: "error", signal: AbortSignal.timeout(url.pathname.endsWith("/checks") ? 95000 : 65000) });
        const text = await response.text();
        if (method === "GET" && /^\/api\/control\/learning-sessions\/[a-f0-9-]{36}$/.test(url.pathname)) {
          const course = response.ok && JSON.parse(text);
          opened = course && url.pathname.endsWith("/" + course.runId)
            ? { runId: course.runId, title: course.title, mode: course.mode, at: Date.now() } : undefined;
        }
        return { status: response.status, type: response.headers.get("content-type") ?? "", body: text };
      },
      async open({ start }) {
        if (await connected(origin)) return origin;
        if (!start) return "";
        const current = localOrigin();
        if (current && current !== origin) throw invalid("args", "Restart Pi Roam to use the new Dojo port.");
        return starting ??= startLocal(origin).finally(() => { starting = undefined; });
      },
    };
  }, { admit: admitOwner });
});
