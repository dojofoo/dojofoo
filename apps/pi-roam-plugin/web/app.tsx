import { type AppProps, homePath, useMessageText, useLinkHref, useSheet } from "@earendil-works/pi-roam/v1/web";
import { useChrome } from "@earendil-works/pi-roam/v1/web/chrome";
import { useState } from "react";
import { HomeBrand, CourseWindow } from "./navigation.tsx";
import { courseRoute } from "./route.ts";
import { useAppearance, useAccount } from "./settings.tsx";
import { Mentor, ActiveMentor, type ActiveChat } from "./chat.tsx";
import { ToolsApp } from "./inspector.tsx";
import { HostedRoot, LocalErrorPage, HostedCourses, Button } from "../dist/uix.js";
import { CoursesApp } from "../contract.ts";
import { messages } from "../messages.ts";
import { useLibrary } from "./library.ts";

export function Courses({ route }: AppProps<string>) {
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
