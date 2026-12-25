import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { useLayoutEffect, useState } from "react";
import { getRouter } from "./router";
import { CourseHostContext, bindCourseHost, type CourseHost } from "./components/course-host";

export function HostedCourses({ host }: { host: CourseHost }) {
  const [router] = useState(() => {
    bindCourseHost(host);
    return getRouter(createMemoryHistory({ initialEntries: [host.route.value] }));
  });
  // The host owns browser history. Replay Back/Forward before subscribing so a
  // host move cannot write another entry or recreate the router and query cache.
  const { route } = host;
  useLayoutEffect(() => {
    const history = router.history;
    if (history.location.pathname !== route.value) history.replace(route.value);
    return history.subscribe(({ action, location }) => {
      if (location.pathname === route.value) return;
      if (action.type === "PUSH") route.go(location.pathname);
      else route.replace(location.pathname);
    });
  }, [router, route]);
  return <CourseHostContext.Provider value={host}><RouterProvider router={router} /></CourseHostContext.Provider>;
}
