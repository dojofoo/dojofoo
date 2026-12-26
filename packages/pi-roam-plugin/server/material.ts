// A session worker can only read its bound material and check the current kata.
import { allow, constant, deny, type FacetHost, invalid, type PiRoamPrincipal, Workspace } from "@earendil-works/pi-roam/v1";
import { mentorKind } from "../dist/client.ts";
import { Material } from "../own.ts";
import type { LocalDojo } from "./local.ts";
import { Store } from "./store.ts";

export function serveMaterial(host: FacetHost<PiRoamPrincipal>, dojo: LocalDojo) {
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
      mentor: self.derive([binding, here.info], ([{ rows }, info]) =>
        info.present && info.private && rows[0] ? mentorKind(rows[0].run) : null),
      verify: () => dojo.verify(privateRun),
      async read({ file }) {
        const run = privateRun();
        const material = await dojo.material(run, file);
        if (privateRun() !== run) throw invalid("args", "The lesson changed.");
        return material;
      },
    };
  }, { admit: (_, p) => constant(p.kind === "worker" ? allow({ session: p.session }) : deny("Session worker required.")) });
}
