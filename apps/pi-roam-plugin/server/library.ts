// Only the Pi owner can open courses, access the local API and create private chats.
import { type FacetHost, invalid, type PiRoamPrincipal, sessionOf, type SessionId } from "@earendil-works/pi-roam/v1";
import { admitOwner, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { dojoPlugin } from "../plugin.ts";
import { Library } from "../own.ts";
import type { LocalDojo } from "./local.ts";
import { Store } from "./store.ts";

export function serveLibrary(host: FacetHost<PiRoamPrincipal>, dojo: LocalDojo) {
  const opening = new Map<string, Promise<SessionId>>();
  host.serve(Library, (_params, principal, _admitted, self) => {
    const store = self.get(Store, {});
    return {
      async mentor({ run: runId, lesson }, ctx) {
        if (principal.kind !== "person") throw invalid("args", "Sign in to open a course.");
        const person = principal.person;
        const { key: run, title } = dojo.mentor(runId, lesson);
        const id = person + "/" + run;
        const pending = opening.get(id);
        if (pending) return pending;
        const start = async () => {
          const name = (await title()).slice(0, 80);
          const things = await ctx.get(Things, {});
          const session = await store.find({ person, run }, ctx);
          if (session && (await things.archivedOf({ workspaces: [session] }, ctx))[0]?.archived === false) return session;
          const { workspace } = await makeWorkspace(things, SessionWorkspace, {
            workspace: await things.pi({}, ctx), name,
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
        const path = dojoPlugin.route("figure") + "/" + encodeURIComponent(query);
        return (await signIns.urlToken({ signIn: caller.signIn, path }, ctx)).url;
      },
      request: dojo.request,
      open: dojo.open,
    };
  }, { admit: admitOwner });
}
