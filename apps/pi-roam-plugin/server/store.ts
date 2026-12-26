// Both directions of a private session binding are written in one transaction.
import { eq, type FacetHost, method, nullable, obj, PersonId, type PiRoamPrincipal, queries, query, SessionId, str } from "@earendil-works/pi-roam/v1";
import { dojoPlugin } from "../plugin.ts";

const key = { person: PersonId, run: str() };
const Sessions = dojoPlugin.table("sessions", {
  version: 1, columns: { ...key, session: SessionId }, key: ["person", "run"],
});
const Courses = dojoPlugin.table("courses", {
  version: 1, columns: { session: SessionId, run: str() }, key: ["session"],
});
export const Store = dojoPlugin.local("store", {
  version: 1, params: {}, members: {
    find: method(obj(key), nullable(SessionId)),
    courses: queries(obj({ run: str() }), { bySession: obj({ session: SessionId }) }),
    bind: method(obj({ ...key, session: SessionId })),
  },
});

export function serveStore(host: FacetHost<PiRoamPrincipal>) {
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
}
