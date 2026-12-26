import { CourseHostContext } from "@/components/course-host";
import { useNavigate } from "@tanstack/react-router";
import { useContext, useEffect, useState } from "react";
import { useToast } from "@dojofoo/uix/components/app-shell";
import { useSidebarState } from "./sidebar-state";

/** Hosts can supply their own settings dialog. The profile page always shows the local library. */
export function useAccountMenu() {
  const navigate = useNavigate();
  const [toast] = useToast();
  const hostUser = useContext(CourseHostContext)?.user;
  const sidebar = useSidebarState();
  const [user, setUser] = useState<{ name: string; email?: string; avatar?: string }>({ name: "Anonymous" });
  useEffect(() => {
    if (hostUser) return;
    const controller = new AbortController();
    void fetch("/api/local/setup", { signal: controller.signal }).then(response => response.ok ? response.json() : null)
      .then(setup => { if (setup?.user?.name) setUser(setup.user); }).catch(() => {});
    return () => controller.abort();
  }, [hostUser]);
  return {
    account: {
      ...sidebar,
      user: hostUser ? { name: hostUser.name, avatar: hostUser.avatar, email: undefined } : user, showUser: true,
      onSettings: hostUser?.openSettings ?? (() => { void navigate({ to: "/settings/$section", params: { section: "theme" }, state: { settingsDepth: 1 } }); }),
      onProfile: () => { void navigate({ to: "/me" }); },
    },
    toast,
  };
}
