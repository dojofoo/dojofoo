import "../styles/command-palette.css";
import { useEffect, useRef, useState } from "react";
import { CommandMenu, type CommandGroup, type CommandMenuProps } from "./command-menu";
import { exitFallbackMs, spring } from "../lib/springs";

/*
 * Command Palette – the Command Menu as a modal: a native dialog (focus trap, Esc, top layer) over a half-transparent
 * dark backdrop. ⌥K (Alt K) opens and closes it from anywhere. The dialog is the one surface – surface 5 with
 * shadow 5, a dialog's place on the elevation ladder – so the menu's own tray and card unwrap into it.
 * It enters on the slow spring and leaves one tier quicker; with reduced motion only the fades remain.
 */

export type CommandPaletteProps = Pick<CommandMenuProps, "query" | "onQueryChange" | "filter" | "assistant" | "header" | "searchLabel" | "emptyMessage" | "shortcut"> & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groups: CommandGroup[];
  /** Called with the command id; for the assistant fallback with "ask" and the typed text */
  onRun?: (id: string, query?: string) => void;
  placeholder?: string;
  className?: string;
};

const isOptionK = (e: KeyboardEvent) => e.altKey && !e.metaKey && !e.ctrlKey && e.code === "KeyK";

export function CommandPalette({ open, onOpenChange, groups, onRun, placeholder, className, ...menu }: CommandPaletteProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  // The menu stays mounted through the exit fade, then leaves – its own ⌘K listener shouldn't run while closed
  const [mounted, setMounted] = useState(open);
  const latest = useRef({ open, onOpenChange });
  latest.current = { open, onOpenChange };

  useEffect(() => {
    const box = dialog.current;
    if (!box) return;
    if (open) {
      setMounted(true);
      if (!box.open) box.showModal();
      return;
    }
    if (box.open) box.close();
    const t = window.setTimeout(() => setMounted(false), exitFallbackMs(spring.slow));
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isOptionK(e)) return;
      e.preventDefault();
      latest.current.onOpenChange(!latest.current.open);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <dialog
      ref={dialog}
      className={["ui-as-palette", className].filter(Boolean).join(" ")}
      aria-label={menu.searchLabel ?? "Command menu"}
      // Esc belongs to the menu first (it clears the search); an empty search then closes through onClose
      onCancel={(e) => e.preventDefault()}
      onClose={() => latest.current.open && onOpenChange(false)}
      // A click on the backdrop lands on the dialog itself
      onClick={(e) => e.target === e.currentTarget && onOpenChange(false)}
    >
      {mounted && (
        <CommandMenu
          groups={groups}
          placeholder={placeholder}
          autoFocus
          shortcut={["⌥", "K"]}
          {...menu}
          onClose={() => onOpenChange(false)}
          onRun={(id, query) => {
            onOpenChange(false);
            onRun?.(id, query);
          }}
        />
      )}
    </dialog>
  );
}
