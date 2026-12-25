import { Link } from "@tanstack/react-router";
import { BrandLogo } from "@dojofoo/uix/components/brand-logo";
import { createContext } from "react";

import { courseHost, type CourseHost } from "../lib/course-host";
export { bindCourseHost, courseHost, courseHref, courseRequest, type CourseHost } from "../lib/course-host";

export const CourseHostContext = createContext<CourseHost | undefined>(undefined);

export function CourseBrand() {
  return courseHost ? courseHost.brand :
    <Link to="/" className="flex items-center" aria-label="Dojo dashboard"><BrandLogo className="aspect-[2567/1211] h-6 w-auto" /></Link>;
}
export function mentorCommands(name = "Sensei") {
  return courseHost ? [{ id: "host", label: "Host", commands: [{ id: "host:inspect", label: "Inspect " + name }] }] : [];
}
