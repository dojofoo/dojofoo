import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { useState } from "react";
import { getRouter } from "./router";
import { HostUser, bindCourseHost, type CourseHost } from "./components/course-host";

export function HostedCourses({ host }: { host: CourseHost }) {
  const [router] = useState(() => {
    bindCourseHost(host);
    return getRouter(createMemoryHistory({ initialEntries: [host.initialPath ?? "/"] }));
  });
  return <HostUser.Provider value={host.user}><RouterProvider router={router} /></HostUser.Provider>;
}
