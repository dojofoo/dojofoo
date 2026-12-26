import { useCourses, CourseBrand } from "@/components/course-host";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell } from "@dojofoo/uix/components/app-shell";
import { Button } from "@dojofoo/uix/components/button";
import { WorkspaceSkeleton } from "@dojofoo/uix/components/workspace-skeleton";
import { CoursePreview } from "@dojofoo/uix/web/course";
import { useAccountMenu } from "@/hooks/use-account-menu";
import { dashboardNavigation, dashboardNavigationKey } from "@/lib/dashboard-navigation";
import { exploreCourses } from "@/lib/starter-courses";

export const Route = createFileRoute("/course/$courseId")({ component: CoursePage });
export type InstalledCourse = { id: string; title: string; workspaceId: string; runId: string; mode: "katas" | "interactive"; kata: string | null;
  description: string; version: string; author?: string; repository?: string; language: string; framework?: string; tags: string[]; lessons: string[] };
function CoursePage() {
  const { host: courseHost, request: courseRequest } = useCourses();
  const { courseId } = Route.useParams();
  const navigate = Route.useNavigate();
  const { account } = useAccountMenu();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const starter = exploreCourses.find(item => item.id === courseId);
  useEffect(() => {
    const controller = new AbortController();
    setError(undefined); setLoading(true);
    void courseRequest("/api/control/courses", { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error("Could not load installed courses.");
      const courses: { dojo: string; runId: string }[] = await response.json();
      const installed = courses.find(item => item.dojo === courseId);
      if (!installed && !starter) throw new Error("Course unavailable.");
      if (installed && !controller.signal.aborted) await navigate({ to: "/learn/$runId/{-$lessonId}", params: { runId: installed.runId }, replace: true });
    }).catch(cause => { if (!controller.signal.aborted) setError(cause.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [courseId, navigate, starter]);
  async function install() {
    setBusy(true); setError(undefined);
    try {
      const response = await courseRequest(`/api/control/starters/${encodeURIComponent(courseId)}/install`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      const body = await response.json(); if (!response.ok) throw new Error(body.error ?? "Could not install the course.");
      const result = await courseRequest(`/api/control/courses/${encodeURIComponent(courseId)}`);
      const descriptor = await result.json();
      if (!result.ok || !descriptor.runId) throw new Error(descriptor.error ?? "Could not open the installed course.");
      await navigate({ to: "/learn/$runId/{-$lessonId}", params: { runId: descriptor.runId }, replace: !!courseHost });
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setBusy(false); }
  }
  return <div className="h-dvh"><AppShell {...account} workspace="Dojo" sidebarWidth="18rem" showNews={false} showOnboarding={false}
    brand={<CourseBrand />}
    navigation={dashboardNavigation()} navigationKey={dashboardNavigationKey} active="explore"
    onNavigate={id => { if (id === "courses" || id === "explore") void navigate({ to: id === "explore" ? "/explore" : "/" }); }}>
    <div className="mx-auto w-full max-w-6xl px-6">
      {loading ? <WorkspaceSkeleton label="Loading course preview" rows={4} /> : starter && <CoursePreview
        course={{ name: starter.title, description: starter.blurb, repository: starter.repo ?? "", author: starter.author,
          language: starter.language ?? "Other", framework: null, mode: starter.mode,
          kataCount: starter.lessonTitles.length, version: starter.version ?? "", tags: starter.tags }}
        card={{ title: starter.title, version: starter.version ?? "", author: starter.author, lessons: starter.lessonTitles.length, art: starter.art, shader: starter.shader }} lessons={starter.lessonTitles}>
        <p className="mb-4 text-sm text-(--muted)">Install this course in the folder where you started Dojo to begin.</p>
        <Button className="justify-self-start" loading={busy} onClick={install}>Install course</Button>
      </CoursePreview>}
      {error && <p role="alert" className="p-6 text-sm text-(--destructive)">{error}</p>}
    </div>
  </AppShell></div>;
}
