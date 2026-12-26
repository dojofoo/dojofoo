import { useCourses } from "@/components/course-host";
import { useEffect, useReducer, useState, type ReactNode } from "react";
import type { Persona } from "@dojofoo/harness/api";
import type { ComposerAgent } from "@dojofoo/uix/containers/assistant-home";
import { Button as UIXButton } from "@dojofoo/uix/components/button";
import { AiMagicIcon } from "@dojofoo/uix/icons";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@dojofoo/ui/dialog";
import { codingAgents } from "@/lib/coding-agents";
import { launchFetch, LaunchTokenError } from "@/lib/launch-token";

export type WorkspaceAgent = { id: string; name: string; selected: boolean };
/** A history pick on another agent: the conversation the page opens once the switch is done (D31) */
export type AgentPick = { id: string; readOnly: boolean };

/** A switch: none (with why the last one failed), its confirmation open, or under way */
type Switch = { status: "idle"; failure?: { message: string; stale: boolean } } | { status: "asking" | "switching"; agentId: string; pick?: AgentPick };
type SwitchEvent = { type: "request"; agentId: string; pick?: AgentPick } | { type: "cancel" | "confirm" | "switched" } | { type: "failed"; message: string; stale: boolean };

function switching(state: Switch, event: SwitchEvent): Switch {
  if (event.type === "failed") return { status: "idle", failure: { message: event.message, stale: event.stale } };
  if (state.status === "switching") return event.type === "switched" ? { status: "idle" } : state;
  if (event.type === "request") return { status: "asking", agentId: event.agentId, ...(event.pick ? { pick: event.pick } : {}) };
  if (state.status === "idle") return state;
  return event.type === "cancel" ? { status: "idle" } : event.type === "confirm" ? { ...state, status: "switching" } : state;
}

/** Selects the coding agent, then hands the switch, with the pick it was for, to the page */
export async function switchWorkspaceAgent(workspaceId: string, agentId: string, pick: AgentPick | undefined,
  onSwitched: (agentId: string, pick?: AgentPick) => void): Promise<void> {
  const response = await launchFetch(`/api/v1/workspaces/${encodeURIComponent(workspaceId)}/agents/${encodeURIComponent(agentId)}/select`, { method: "POST" });
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { message?: unknown };
    throw new Error(typeof body.message === "string" ? body.message : `The coding agent could not be switched (${response.status}).`);
  }
  onSwitched(agentId, pick);
}

/** The workspace's coding agent, chosen in the composer's agent menu or by a history pick after a confirmation; both personas run on it. */
export function useWorkspaceAgent({ workspaceId: workspace, persona, onSwitched }: {
  workspaceId?: string;
  persona: Persona;
  /** After a switch; with the pick it was for, which the page opens in the same update (decision 17) */
  onSwitched(agentId: string, pick?: AgentPick): void;
}): {
  agents: ComposerAgent[];
  /** `GET /agents` as it lists them */
  list: WorkspaceAgent[];
  selected?: string;
  switching: boolean;
  /** Opens the confirmation, for a history pick when `pick` is given; a no-op for the selected agent */
  request(agentId: string, pick?: AgentPick): void;
  /** The confirmation, rendered by the page */
  dialog: ReactNode;
  /** Why the last switch failed, with "Reload the page" when the page's launch token is out of date */
  notice: ReactNode;
} {
  // The host owns the model picker. Its workspace never goes to the local agent API.
  const workspaceId = useCourses().host ? undefined : workspace;
  const [list, setList] = useState<WorkspaceAgent[]>([]);
  const [reload, setReload] = useState(0);
  const [change, send] = useReducer(switching, { status: "idle" });
  const pending = change.status === "idle" ? undefined : change;
  useEffect(() => { setList([]); }, [workspaceId]);
  useEffect(() => {
    if (!workspaceId) return;
    const controller = new AbortController();
    // Pages whose API doesn't list agents keep the menu empty
    void fetch(`/api/v1/workspaces/${encodeURIComponent(workspaceId)}/agents`, { signal: controller.signal })
      .then(response => response.ok ? response.json() as Promise<{ data?: unknown }> : undefined)
      .then(body => { if (!controller.signal.aborted && Array.isArray(body?.data)) setList(body.data as WorkspaceAgent[]); })
      .catch(() => {});
    return () => controller.abort();
  }, [workspaceId, reload]);
  const selected = list.find(agent => agent.selected)?.id;
  const name = (agentId?: string) => list.find(agent => agent.id === agentId)?.name ?? agentId ?? "";

  async function confirm() {
    if (!workspaceId || change.status !== "asking") return;
    const { agentId, pick } = change;
    send({ type: "confirm" });
    try {
      await switchWorkspaceAgent(workspaceId, agentId, pick, (switched, picked) => {
        send({ type: "switched" });
        setReload(attempt => attempt + 1);
        onSwitched(switched, picked);
      });
    } catch (cause) {
      send({ type: "failed", message: cause instanceof Error ? cause.message : String(cause), stale: cause instanceof LaunchTokenError });
    }
  }

  return {
    agents: list.map(agent => ({ value: agent.id, name: agent.name, icon: codingAgents.find(item => item.value === agent.id)?.icon ?? AiMagicIcon })),
    list,
    selected,
    switching: change.status === "switching",
    request(agentId, pick) {
      if (agentId !== selected) send({ type: "request", agentId, pick });
    },
    dialog: <Dialog open={Boolean(pending)} onOpenChange={open => { if (!open) send({ type: "cancel" }); }}>
      <DialogContent className="ui-as" style={{ borderRadius: "var(--box-radius)", background: "var(--surface-5)", boxShadow: "var(--shadow-5)" }}>
        <DialogHeader>
          <DialogTitle>Switch this workspace to {name(pending?.agentId)}?</DialogTitle>
          <DialogDescription>
            {persona === "kyoshi" ? `Kyoshi will use ${name(pending?.agentId)} for this draft.` : `Sensei will use ${name(pending?.agentId)} for every lesson in this workspace.`}
            {/* D31's wording; an ended Kyoshi pick can't continue, so it says how it opens (decision 13) */}
            {pending?.pick ? pending.pick.readOnly ? " It opens read-only."
              : ` The conversation continues if it still can; otherwise a new conversation starts on ${name(pending.agentId)}.`
              : selected ? ` Switch back to ${name(selected)} to return to this conversation.` : null}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<UIXButton variant="ghost" disabled={change.status === "switching"}>Cancel</UIXButton>} />
          <UIXButton disabled={change.status === "switching"} onClick={() => void confirm()}>Switch</UIXButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>,
    notice: change.status === "idle" && change.failure ? <div role="alert" className="flex items-center gap-2 px-2 pt-1 text-xs text-destructive">
      <span>{change.failure.message}</span>
      {change.failure.stale ? <UIXButton size="sm" variant="secondary" onClick={() => window.location.reload()}>Reload the page</UIXButton> : null}
    </div> : null,
  };
}
