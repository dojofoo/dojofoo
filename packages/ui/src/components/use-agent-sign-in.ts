import type { AccessProvider, AuthType, LoginState } from "@dojofoo/protocol";
import { useEffect, useRef, useState } from "react";
import { chatApiError } from "@/lib/chat-failure";
import { launchFetch } from "@/lib/launch-token";

const agentApi = (workspaceId: string, path: string) => `/api/v1/workspaces/${encodeURIComponent(workspaceId)}${path}`;

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await launchFetch(url, init);
  if (!response.ok) throw await chatApiError(response);
  return response.json() as Promise<T>;
}

const message = (error: unknown) => error instanceof Error ? error.message : String(error);

/**
 * The coding agent's sign-in (the harness's agentAccess, through /agents/{id}/providers and /logins): its providers, and a sign-in
 * that the dialog shows while it runs, polled once a second. `onSignedIn` runs when one succeeds, so the models can be read again.
 */
export function useAgentSignIn(workspaceId: string, agent: string, onSignedIn: () => void) {
  const [providers, setProviders] = useState<AccessProvider[]>();
  const [error, setError] = useState<string>();
  const [open, setOpen] = useState(false);
  // The provider whose login lapsed, when the sign-in opened from its model
  const [provider, setProvider] = useState<string>();
  const [login, setLogin] = useState<LoginState>();
  const signedIn = useRef(onSignedIn);
  signedIn.current = onSignedIn;

  const check = async (signal?: AbortSignal) => {
    const response = await fetch(agentApi(workspaceId, `/agents/${encodeURIComponent(agent)}/providers?per_page=500`), { signal, cache: "no-store" });
    if (!response.ok) throw await chatApiError(response);
    const { data } = await response.json() as { data: AccessProvider[] };
    if (!signal?.aborted) { setProviders(data); setError(undefined); }
    return data.some(item => item.status.configured);
  };
  useEffect(() => {
    const controller = new AbortController();
    void check(controller.signal).catch(cause => {
      if (!controller.signal.aborted) { setProviders([]); setError(message(cause)); }
    });
    return () => controller.abort();
  }, [workspaceId, agent]);

  const running = login?.status === "running" ? login.id : undefined;
  useEffect(() => {
    if (!running) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void call<LoginState>(agentApi(workspaceId, `/logins/${encodeURIComponent(running)}`), { signal: controller.signal }).then(next => {
        if (!controller.signal.aborted) setLogin(next);
      }, cause => {
        if (!controller.signal.aborted) setLogin(current => current && { ...current, status: "failed", error: message(cause) });
      });
    }, 1000);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [workspaceId, running, login]);

  // A fast login can already be complete on POST or when answering a prompt.
  const completed = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (login?.status !== "succeeded" || completed.current === login.id) return;
    completed.current = login.id;
    signedIn.current();
    void check().catch(cause => setError(message(cause)));
  }, [login]);

  const send = (path: string, init: RequestInit) => call<LoginState>(agentApi(workspaceId, path), init).then(setLogin,
    cause => setLogin(current => ({ ...(current ?? { id: "", agent: agent as LoginState["agent"], provider: "", type: "oauth", events: [] }),
      status: "failed", error: message(cause) })));
  const json = (body: unknown): RequestInit => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  return {
    /** Dojo can sign this agent in: it has providers */
    available: Boolean(providers?.length),
    /** Signed in to none of its providers */
    needed: Boolean(providers?.length) && !providers!.some(provider => provider.status.configured),
    check,
    show: (lapsed?: string) => {
      if (!running) setLogin(undefined);
      setProvider(lapsed);
      setOpen(true);
    },
    dialog: {
      open, onOpenChange: setOpen, ...(provider ? { provider } : {}), providers: providers ?? [], loading: providers === undefined, ...(error ? { error } : {}),
      ...(login ? { login } : {}),
      onStart: (provider: string, type: AuthType) => { void send(`/agents/${encodeURIComponent(agent)}/logins`, json({ provider, type })); },
      onAnswer: (prompt: string, value: string) => { if (login) void send(`/logins/${encodeURIComponent(login.id)}/answer`, json({ prompt, value })); },
      onCancel: () => { if (login?.status === "running") void send(`/logins/${encodeURIComponent(login.id)}`, { method: "DELETE" }); },
    },
  };
}
