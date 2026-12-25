import { useContext } from "react";
import { useBlocker, type ShouldBlockFn } from "@tanstack/react-router";
import { Button } from "@dojofoo/uix/components/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@dojofoo/ui/dialog";
import { CourseHostContext } from "./course-host";

export function LeaveEditorDialog({ kind, file, shouldBlockFn, enableBeforeUnload = false }: {
  kind: "lesson" | "draft";
  file?: string;
  shouldBlockFn: ShouldBlockFn;
  enableBeforeUnload?: boolean | (() => boolean);
}) {
  const host = useContext(CourseHostContext);
  const leaving = useBlocker({ shouldBlockFn, enableBeforeUnload, withResolver: true });
  return <Dialog open={leaving.status === "blocked"} onOpenChange={open => {
    if (open || leaving.status !== "blocked") return;
    leaving.reset();
    // Browser Back already changed the host address. Cancel returns to the editor.
    if (host && host.route.value !== leaving.current.pathname) host.route.go(leaving.current.pathname);
  }}>
    <DialogContent container={host?.container.current} className="ui-as rounded-(--box-radius) bg-(--surface-5) shadow-(--shadow-5)">
      <DialogHeader>
        <DialogTitle>Leave this {kind}?</DialogTitle>
        <DialogDescription>Your unsaved changes{file ? " to " + file : ""} will be discarded.</DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <DialogClose render={<Button variant="ghost">Cancel</Button>} />
        <Button onClick={() => leaving.proceed?.()}>Leave {kind}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
