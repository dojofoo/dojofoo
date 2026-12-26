import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { useLayoutEffect, useState } from "react";
export { courseArt } from "./lib/course-color";
import { getRouter } from "./router";
import { CourseHostContext, type CourseHost } from "./components/course-host";

// TanStack still scrolls the window to the top by default on navigation. Leave that to the host.
const restoreWindow = () => false;

export function HostedCourses({ host }: { host: CourseHost }) {
  const [router] = useState(() => getRouter(createMemoryHistory({ initialEntries: [host.route.value] }), host));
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
  return <CourseHostContext.Provider value={host}>
    <RouterProvider router={router} context={{ courseHost: host }} scrollRestoration={restoreWindow} />
  </CourseHostContext.Provider>;
}
