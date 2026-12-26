import type { CourseReply, RequestData } from "../hosted/client";
import type { ComponentType, ReactNode } from "react";

export type CourseRequest = (url: string, init?: RequestInit) => Promise<Response>;

export type MentorProps = {
  run: string;
  lesson: string;
  aboveComposer?: ReactNode;
  review?(file: string, before: string, after: string): string;
  practice?: { title: string; open(): void };
  kata?: { beforeSend?: () => Promise<boolean>; checked(): void; passed: boolean; next?: () => void };
};

export type CourseTransport = {
  request: CourseRequest;
  asset(path: string): string;
  figure(query: string): Promise<string | undefined>;
  activity: string;
};

export type CourseHost = CourseTransport & {
  brand: ReactNode;
  route: { value: string; go(path: string): void; replace(path: string): void };
  href(path: string): string;
  user: { name: string; avatar?: string; openSettings(): void };
  Mentor: ComponentType<MentorProps>;
  inspect?(): void;
};

/** Adapt a host's message transport to the HTTP interface used by course pages. */
export function courseTransport(origin: string, bridge: {
  send(input: RequestData): Promise<CourseReply | undefined>;
  figure: CourseTransport["figure"];
  offline(editing: boolean): void;
}): CourseTransport {
  return {
    asset: path => origin + path,
    activity: origin + "/api/interactive/activity",
    figure: bridge.figure,
    async request(url, init) {
      init?.signal?.throwIfAborted();
      const path = url.startsWith(origin + "/") ? url.slice(origin.length) : url;
      const method = init?.method ?? "GET";
      const result = await bridge.send({ path, method, body: String(init?.body ?? "") });
      init?.signal?.throwIfAborted();
      if (!result) {
        // Keep a draft mounted even if its first file read or save predates the chat.
        bridge.offline(method === "PUT" || path.startsWith("/api/authoring/files/"));
        throw new Error("Dojo is offline.");
      }
      const { status, type, body } = result;
      return new Response(status === 204 ? null : body, { status, headers: { "content-type": type } });
    },
  };
}
