// Adapt Roam's owner-only Library to the same requests the standalone course UI makes.
import { useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useMemo, useState } from "react";
import { courseTransport } from "../dist/uix.js";
import { Library } from "../own.ts";

type Connection =
  | { kind: "opening" }
  | { kind: "ready"; origin: string }
  | { kind: "offline"; origin?: string; editing: boolean };

export function useLibrary() {
  const local = location.hostname === "127.0.0.1";
  const hold = useHeld(Library, {}, []);
  const access = hold.kind === "ready" ? hold.held.plain : undefined;
  const { overlap } = useAction(access);
  const probe = useAction(access);
  const launch = useAction(access);
  const [connection, setConnection] = useState<Connection>({ kind: "opening" });
  const opening = connection.kind === "opening";
  const ready = connection.kind === "ready";
  const origin = connection.kind === "opening" ? undefined : connection.origin;
  const issue = !local ? "Open Pi Roam on 127.0.0.1 on the Dojo machine." :
    hold.kind === "failed" ? hold.error : hold.kind === "unavailable" ? hold.why ?? "Courses unavailable." :
    launch.error ?? probe.error;

  useEffect(() => {
    if (!local || !access || ready || launch.pending) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async (start = false) => {
      const result = await probe.overlap(ctx => access.open({ start }, ctx));
      if (!active) return;
      if (result.kind === "done" && result.value) setConnection({ kind: "ready", origin: result.value });
      else {
        setConnection(old => old.kind === "opening" ? { kind: "offline", editing: false } : old);
        timer = setTimeout(poll, 2500);
      }
    };
    void poll(opening);
    return () => { active = false; clearTimeout(timer); };
  }, [local, access, opening, ready, launch.pending, probe.overlap]);

  async function start() {
    if (!local || !access) return;
    const result = await launch.run(ctx => access.open({ start: true }, ctx));
    if (result.kind === "done" && result.value) setConnection({ kind: "ready", origin: result.value });
  }

  const transport = useMemo(() => {
    if (!origin || !access || !local) return;
    return courseTransport(origin, {
      async figure(query) {
        const result = await overlap(ctx => access.figure({ query }, ctx));
        return result.kind === "done" ? result.value : undefined;
      },
      async send(input) {
        const result = await overlap(ctx => access.request(input, ctx));
        if (result.kind === "done") return result.value;
        const health = await overlap(ctx => access.open({ start: false }, ctx));
        if (health.kind === "done" && !health.value) return;
        throw new Error("The course request failed. Please try again.");
      },
      offline(editing) {
        setConnection(old => ({ kind: "offline", origin, editing: editing || (old.kind === "offline" && old.editing) }));
      },
    });
  }, [access, origin, local, overlap]);
  return { origin, transport, issue, start: local && access ? start : undefined, starting: launch.pending,
    offline: connection.kind === "offline", editing: connection.kind === "offline" && connection.editing };
}
