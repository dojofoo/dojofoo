import type { UIMessage } from "@tanstack/ai-client";
import type { SessionRecord } from "@dojofoo/harness/api";

type Link = Pick<SessionRecord, "id" | "agent" | "courseId" | "lessonId" | "persona" | "replacedBy" | "unavailable">;

/** Follow explicit replacements only. A model change, another agent or another lesson is never evidence of a link. */
export function earlierSessions<T extends Link>(records: readonly T[], current: Link): T[] {
  const prior = new Map(records.filter(item => item.replacedBy && item.agent === current.agent &&
    item.persona === current.persona && item.courseId === current.courseId && item.lessonId === current.lessonId)
    .map(item => [item.replacedBy, item]));
  const earlier: T[] = [];
  const seen = new Set([current.id]);
  for (let item = prior.get(current.id); item && !seen.has(item.id); item = prior.get(item.id)) {
    seen.add(item.id);
    if (!item.unavailable) earlier.push(item);
  }
  return earlier.reverse();
}

export type AnchoredChatEvent = {
  afterMessageId: string | null;
  message: UIMessage;
};

/** Merge host-owned events into the agent transcript without transferring ownership. */
export function projectChatTimeline(messages: readonly UIMessage[], events: AnchoredChatEvent[]): UIMessage[] {
  const projected: UIMessage[] = [];
  const remaining = new Map(events.map((event) => [event.message.id, event]));
  for (const message of messages) {
    projected.push(message);
    for (const event of events) {
      if (event.afterMessageId === message.id && remaining.delete(event.message.id)) projected.push(event.message);
    }
  }
  for (const event of events) {
    if (remaining.delete(event.message.id)) projected.push(event.message);
  }
  return projected;
}
