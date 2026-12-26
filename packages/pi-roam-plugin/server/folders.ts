import { type Context, type Ctx, type PersonId, type PiRoamPrincipal, type Reference, type SessionId, type WorkspaceId, sessionOf, Workspace, withTicks } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, setRowFacts, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { Folder } from "../contract.ts";
import type { Store } from "./store.ts";
import type { LocalDojo } from "./local.ts";

type Call = Ctx<PiRoamPrincipal>;

// A logical place, without a Coding project's working directory or new session defaults.
export function courseFolders() {
  const opening = new Map<string, Promise<WorkspaceId>>();
  async function folder(things: Reference<typeof Things>, parent: WorkspaceId, person: PersonId, name: string, ctx: Call) {
    const place = await ctx.get(Workspace, { workspace: parent });
    try {
      const children = await place.children.watch(ctx);
      const found = children.value.rows.find(row => row.kind === Folder.name && row.name === name &&
        row.presence.kind === "present" && row.presence.access.private);
      await children.stop();
      if (found) return found.workspace;
      return (await makeWorkspace(things, Folder, {
        workspace: parent, name, by: { kind: "person", person }, input: {},
      }, ctx)).workspace;
    } finally { place.release(); }
  }

  async function destination(things: Reference<typeof Things>, person: PersonId, { path, art }: { path: string[]; art?: { course: string; color?: string; hue?: number } }, ctx: Call) {
    let parent = await things.pi({}, ctx);
    for (const [index, name] of path.entries()) {
      const key = JSON.stringify([person, parent, name]);
      let pending = opening.get(key);
      if (!pending) {
        pending = folder(things, parent, person, name, ctx).finally(() => opening.delete(key));
        opening.set(key, pending);
      }
      parent = await pending;
      if (index === 1 && art) await setRowFacts(things, Folder, { row: parent, summary: art }, ctx);
    }
    return parent;
  }

  // Move only legacy private chats that still belong to this owner and sit directly under Pi.
  async function organize(store: Reference<typeof Store>, dojo: LocalDojo, person: PersonId, ctx: Call) {
    const things = await ctx.get(Things, {});
    const parent = await things.pi({}, ctx);
    const root = await ctx.get(Workspace, { workspace: parent });
    try {
      const children = await root.children.watch(ctx);
      const rows = children.value.rows.filter(row => row.kind === SessionWorkspace.name && row.presence.kind === "present" && row.presence.access.private);
      await children.stop();
      for (const row of rows) {
        const run = await boundRun(store, person, sessionOf(row.workspace), ctx);
        if (!run) continue;
        const [id, lesson = ""] = run.split("?");
        const course = await dojo.mentor(id, lesson).details().catch(() => undefined);
        if (!course) continue;
        const to = await destination(things, person, course, ctx);
        await withTicks(root, "move")!.moveWorkspace({ workspace: row.workspace, to }, ctx);
      }
    } finally { root.release(); }
  }
  return { destination, organize };
}

export async function boundRun(store: Reference<typeof Store>, person: PersonId, session: SessionId, ctx: Context) {
  const run = (await store.courses.bySession.page({ session }, 1, ctx)).items[0]?.run;
  if (run && await store.find({ person, run }, ctx) === session) return run;
}
