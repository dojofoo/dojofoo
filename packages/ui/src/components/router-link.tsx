import { createLink } from "@tanstack/react-router";
import { useCourses } from "./course-host";
import type { NavigationAnchorProps } from "@dojofoo/uix/components/navigation-link";

// Keep router destinations local. Only the anchor copied or opened in another tab needs the host address.
const Link = createLink(function CourseLink({ href, ...props }: NavigationAnchorProps) {
  const { href: resolve } = useCourses();
  return <a {...props} href={href ? resolve(href) : href} />;
});

/** UIX supplies built hrefs; TanStack owns history, preloading and view transitions. A course run is local, so its link
 *  preloads as soon as it is on screen (TanStack Router, "Preloading": viewport); other links preload on intent. */
export function RouterLink({ href, ...props }: NavigationAnchorProps) {
  return <Link {...props} to={href ?? "/"} href={href} activeOptions={{ exact: true }} {...(href?.startsWith("/learn/") ? { preload: "viewport" as const } : {})} />;
}
