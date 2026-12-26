import { useCourses } from "@/components/course-host";
import { useEffect, useRef } from "react";

/** The refresh loop: a change while a refresh runs queues one more, which runs after it */
type Watch = "idle" | "refreshing" | "queued" | "disposed";

function watch(state: Watch, event: "changed" | "refreshed" | "failed" | "disposed"): Watch {
  if (event === "disposed" || state === "disposed") return "disposed";
  if (event === "changed") return state === "idle" ? "refreshing" : "queued";
  return event === "refreshed" && state === "queued" ? "refreshing" : "idle";
}

/** Refresh after the server watcher is ready, including every reconnect. */
export function useAuthoringWatch(url: string, refresh: () => Promise<void>, onError: (error: string) => void) {
  const hosted = !!useCourses().host;
  const callbacks = useRef({ refresh, onError });
  callbacks.current = { refresh, onError };
  useEffect(() => {
    let state: Watch = "idle";
    const send = (event: Parameters<typeof watch>[1]) => (state = watch(state, event));
    let socket: WebSocket;
    let retry: ReturnType<typeof setTimeout>;
    async function invalidate() {
      if (send("changed") !== "refreshing") return;
      try {
        do { await callbacks.current.refresh(); } while (send("refreshed") === "refreshing");
      } catch (cause) {
        if (state !== "disposed") callbacks.current.onError(cause instanceof Error ? cause.message : String(cause));
        send("failed");
      }
    }
    function connect() {
      const endpoint = new URL(url, window.location.href);
      endpoint.protocol = endpoint.protocol === "https:" ? "wss:" : "ws:";
      socket = new WebSocket(endpoint);
      socket.onmessage = event => {
        const notice = JSON.parse(event.data);
        if (notice.method === "workspace.changed") void invalidate();
        if (notice.method === "workspace.watch.error") callbacks.current.onError(notice.params.error);
      };
      socket.onclose = () => {
        if (state !== "disposed") retry = setTimeout(connect, 1000);
      };
    }
    if (hosted) {
      const refreshOnFocus = () => void invalidate();
      window.addEventListener("focus", refreshOnFocus);
      return () => { send("disposed"); window.removeEventListener("focus", refreshOnFocus); };
    }
    connect();
    return () => { send("disposed"); clearTimeout(retry); socket.close(); };
  }, [hosted, url]);
}
