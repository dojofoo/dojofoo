import { Link } from "@tanstack/react-router";
import { BrandLogo } from "@dojofoo/uix/components/brand-logo";
import { createContext, useContext, type ReactNode } from "react";
import type { CourseHost, CourseRequest, MentorProps } from "../lib/course-host";
import { launchFetch } from "../lib/launch-token";

export type { CourseHost, CourseTransport, MentorProps } from "../lib/course-host";
export const CourseHostContext = createContext<CourseHost | undefined>(undefined);

const localRequest: CourseRequest = (path, init) => fetch(path, init);
const localPath = (path: string) => path;

export function useCourses() {
  const host = useContext(CourseHostContext);
  return {
    host,
    request: host?.request ?? localRequest,
    update: host?.request ?? launchFetch,
    href: host?.href ?? localPath,
    asset: host?.asset ?? localPath,
    runHostCommand(id: string) {
      if (id !== "host:inspect" || !host?.inspect) return false;
      host.inspect();
      return true;
    },
    mentorCommands: (name = "Sensei") => host?.inspect
      ? [{ id: "host", label: "Host", commands: [{ id: "host:inspect", label: "Inspect " + name }] }]
      : [],
  };
}

export function CourseBrand() {
  const { host } = useCourses();
  return host ? host.brand :
    <Link to="/" className="flex items-center" aria-label="Dojo dashboard"><BrandLogo className="aspect-[2567/1211] h-6 w-auto" /></Link>;
}

export function CourseMentor({ children, ...props }: MentorProps & { children: ReactNode }) {
  const { host } = useCourses();
  return host ? <host.Mentor {...props} /> : children;
}
