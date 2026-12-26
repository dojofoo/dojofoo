import { sessionOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { ButtonLink } from "@earendil-works/elanor-react";
import { CourseLink } from "../own.ts";
import { type AppProps, useAction, useHeld, usePageView, redirect, homePath, useMessageText, useLinkHref, useSheet } from "@earendil-works/pi-roam/v1/web";
import { useChrome } from "@earendil-works/pi-roam/v1/web/chrome";
import { useState, useEffect } from "react";
import { HomeBrand, CourseWindow, OpenInDojo } from "./navigation.tsx";
import { courseRoute } from "./route.ts";
import { useAppearance, useAccount } from "./settings.tsx";
import { Mentor, ActiveMentor, type ActiveChat } from "./chat.tsx";
import { ToolsApp } from "./inspector.tsx";
import { HostedRoot, LocalErrorPage, HostedCourses, Button } from "../dist/uix.js";
import { CoursesApp } from "../contract.ts";
import { messages } from "../messages.ts";
import { useLibrary } from "./library.ts";

export function Courses(props: AppProps<string>) {
  return props.focus?.kind === "workspace" ? <LinkedCourse session={props.focus.workspace} /> : <LibraryApp {...props} />;
}

export function CourseToolbar() {
  const page = usePageView();
  if (page.kind !== "app" || page.app.id !== CodingApp || page.target?.kind !== "workspace" ||
    page.path.at(-1)?.kind !== SessionWorkspace.name) return null;
  return <LinkedCourse key={page.target.workspace} session={page.target.workspace} toolbar />;
}

function LinkedCourse({ session, toolbar = false }: { session: WorkspaceId; toolbar?: boolean }) {
  const hold = useHeld(CourseLink, { session: sessionOf(session) }, []);
  const access = hold.kind === "ready" ? hold.held.plain : undefined;
  const { overlap, error } = useAction(access);
  const href = useLinkHref();
  const [link, setLink] = useState<string>();
  useEffect(() => {
    if (!access) return;
    let active = true;
    void overlap(ctx => access.path({}, ctx)).then(result => {
      if (!active || result.kind !== "done") return;
      if (!result.value) return setLink("");
      const path = homePath(courseRoute.format(result.value), CoursesApp);
      if (toolbar) setLink(path);
      else redirect(path);
    });
    return () => { active = false; };
  }, [access, toolbar, overlap]);
  if (toolbar) return link ? <TitleBarItem>
    <ButtonLink hierarchy="tertiary" density="compact" href={href(link)} aria-label="Open in Dojo.foo">
      <OpenInDojo />
    </ButtonLink>
  </TitleBarItem> : null;
  return error ?? (hold.kind === "failed" ? hold.error : hold.kind === "unavailable" || link === "" ? "Course unavailable." : "Opening course…");
}

function LibraryApp({ route }: AppProps<string>) {
  const text = useMessageText();
  const href = useLinkHref();
  useChrome(false);
  const user = useAccount();
  const { origin, transport, offline, editing, issue, start, starting } = useLibrary();
  const sheet = useSheet();
  const inspect = sheet.isOpen("tools");
  const [target, mount] = useState<HTMLDivElement | null>(null);
  const [session, setSession] = useState<ActiveChat>();
  const appearance = useAppearance();
  const mounted = transport && user;
  return <ActiveMentor.Provider value={{ update: setSession, target, mount }}>
    <div data-dojo-app={appearance.mode} className="contents">
      <HostedRoot appearance={appearance}>
        <div className="relative h-full w-full">
          {/* Keep the lesson or draft editor alive behind recovery. The library reloads its queries on reconnect. */}
          {mounted && (!offline || editing || session) &&
            <CourseWindow hidden={inspect || offline}>
              <HostedCourses key={origin} host={{
                route,
                href: path => href(homePath(courseRoute.format(path), CoursesApp)),
                user,
                brand: <HomeBrand />, Mentor, inspect: () => sheet.open("tools"),
                ...transport,
              }} />
            </CourseWindow>}
          {(!mounted || offline) && (
            !offline && !issue ?
              <div className="ui-as grid h-full place-content-center bg-(--panel) text-(--ink)">{text(messages.message("opening"))}</div> :
              <div className="h-full overflow-auto">
                <LocalErrorPage brand={<HomeBrand />}
                  description="Dojo couldn’t open your courses. This page reconnects automatically when Dojo is available."
                  trace={issue || "The local Dojo server is unavailable."}
                  actions={<>
                    {start && <Button loading={starting} onClick={start}>{text(messages.message("start"))}</Button>}
                    <Button variant="secondary" onClick={() => sheet.open("tools")}>{text(messages.message("inspect"))}</Button>
                  </>} />
              </div>)}
          {inspect && <div className="absolute inset-0 bg-(--page) [&_.base-ui-disable-scrollbar]:[scrollbar-width:none]"><ToolsApp current={session} back={sheet.close} /></div>}
        </div>
      </HostedRoot>
    </div>
  </ActiveMentor.Provider>;
}
