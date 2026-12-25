import type { ComponentType, ReactNode, RefObject } from "react";

export type CourseHost = {
  brand: ReactNode;
  container: RefObject<HTMLElement | null>;
  route: { value: string; go(path: string): void; replace(path: string): void };
  href(path: string): string;
  user: { name: string; avatar?: string; openSettings(): void };
  Mentor: ComponentType<{ run: string; lesson: string; aboveComposer?: ReactNode; review?(file: string, before: string, after: string): string; practice?: { title: string; open(): void };
    kata?: { beforeSend?: () => Promise<boolean>; checked(): void; passed: boolean; next?: () => void };
  }>;
  inspect(): void;
  request(url: string, init?: RequestInit): Promise<Response>;
  asset(url: string): string;
  figure(query: string): Promise<string | undefined>;
  activity: string;
};

// A separately bundled host has its own module instance. The standalone app
// keeps its original router, same-origin fetch and local agent.
export let courseHost: CourseHost | undefined;
export function bindCourseHost(host: CourseHost) { courseHost = host; }

export function courseHref(path: string) { return courseHost ? courseHost.href(path) : path; }

export function courseRequest(url: string, init?: RequestInit) {
  return courseHost ? courseHost.request(url, init) : fetch(url, init);
}
