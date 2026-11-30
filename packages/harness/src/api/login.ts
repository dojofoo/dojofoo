import type { AuthInteraction, AuthType } from "@earendil-works/pi-ai";
import type { AgentId, AuthEvent, AuthPrompt, LoginState } from "@dojofoo/protocol";
import { randomUUID } from "node:crypto";
import type { AgentAccess } from "./runtime";

/** A sign-in running in the server: the browser reads its state, answers its question and can cancel it */
export interface LoginSession {
  state(): LoginState;
  /** Answers the waiting question; false when `promptId` is not the one waiting */
  answer(promptId: string, value: string): boolean;
  cancel(): void;
  /** Settles when the sign-in ends, however it ends */
  done: Promise<void>;
}

// A structured clone of Pi's event or question is its JSON form, protocol's copy of the type (test/access.test.ts keeps them equal)

type Waiting = { prompt: AuthPrompt & { id: string }; resolve(value: string): void; reject(error: Error): void };
/** A cancelled sign-in keeps running until the agent's login gives up */
type Login = { status: "running"; waiting?: Waiting; cancelled?: true } | { status: "succeeded" | "cancelled" } | { status: "failed"; error: string };
type LoginEvent = { type: "ask"; waiting: Waiting } | { type: "settle"; promptId: string } | { type: "cancel" } | { type: "succeeded" } | { type: "failed"; error: string };

/** An ended sign-in takes no event */
function transition(login: Login, event: LoginEvent): Login {
  if (login.status !== "running") return login;
  switch (event.type) {
    case "ask": return { ...login, waiting: event.waiting };
    case "settle": return login.waiting?.prompt.id === event.promptId ? { ...login, waiting: undefined } : login;
    case "cancel": return { ...login, cancelled: true };
    case "succeeded": return { status: "succeeded" };
    case "failed": return login.cancelled ? { status: "cancelled" } : { status: "failed", error: event.error };
  }
}

/**
 * Runs `access.login` with a Pi `AuthInteraction` whose events and questions are kept for the browser to read. Answers are passed
 * to the agent and never kept: an API key is a `secret` answer. The sign-in fails after `timeoutMs`.
 */
export function startLogin(access: AgentAccess, request: { agent: AgentId; provider: string; type: AuthType },
  timeoutMs = 10 * 60_000): LoginSession {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error("The sign-in timed out.")), timeoutMs);
  timer.unref?.();
  const id = randomUUID();
  const events: AuthEvent[] = [];
  let login: Login = { status: "running" };
  const send = (event: LoginEvent) => { login = transition(login, event); };
  const waiting = () => login.status === "running" ? login.waiting : undefined;

  const interaction: AuthInteraction = {
    signal: controller.signal,
    notify(event) {
      if (login.status === "running") events.push(structuredClone(event) as AuthEvent);
    },
    prompt({ signal, ...prompt }) {
      return new Promise<string>((resolve, reject) => {
        const promptId = randomUUID();
        const settle = () => { const before = login; send({ type: "settle", promptId }); return login !== before; };
        send({ type: "ask", waiting: { prompt: { ...structuredClone(prompt) as AuthPrompt, id: promptId },
          resolve: value => settle() && resolve(value), reject: error => settle() && reject(error) } });
        // Pi aborts a question that something else answered (a manual code raced against its callback server)
        for (const source of [signal, controller.signal]) {
          source?.addEventListener("abort", () => { const current = waiting(); if (current?.prompt.id === promptId) current.reject(reason(source)); }, { once: true });
        }
      });
    },
  };

  const done = (async () => {
    try {
      await access.login(request.provider, request.type, interaction);
      send({ type: "succeeded" });
    } catch (error) {
      send({ type: "failed", error: controller.signal.aborted ? reason(controller.signal).message : error instanceof Error ? error.message : String(error) });
    } finally {
      clearTimeout(timer);
    }
  })();

  return {
    state: () => {
      const prompt = waiting()?.prompt;
      return structuredClone({ id, ...request, status: login.status, events, ...(prompt ? { prompt } : {}), ...(login.status === "failed" ? { error: login.error } : {}) });
    },
    answer(promptId, value) {
      const current = waiting();
      if (current?.prompt.id !== promptId) return false;
      current.resolve(value);
      return true;
    },
    cancel() {
      if (login.status !== "running") return;
      send({ type: "cancel" });
      controller.abort(new Error("The sign-in was cancelled."));
    },
    done,
  };
}

const reason = (signal: AbortSignal) => signal.reason instanceof Error ? signal.reason : new Error("The sign-in was cancelled.");
