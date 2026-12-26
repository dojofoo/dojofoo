import "../styles/setup-guide.css";
import { useEffect, useState } from "react";

/*
 * Setup Guide – an onboarding panel with a progress bar and collapsible task groups, in a single self-contained file.
 * Tasks unlock one after another; finished tasks and groups are struck through.
 */

export type SetupTask = {
  id: string;
  label: string;
  done?: boolean;
};

export type SetupGroup = {
  id: string;
  title: string;
  tasks: SetupTask[];
};

export type SetupGuideProps = {
  title?: string;
  groups: SetupGroup[];
  /** Shows an "Edit" link in the header */
  onEdit?: () => void;
  /** Shows a close button in the header */
  onClose?: () => void;
  /** Called with the ids of all finished tasks */
  onChange?: (done: string[]) => void;
  /** Always open: no minimize or close – e.g. while the app's own setup runs and the guide follows it */
  pinned?: boolean;
  className?: string;
};

export function SetupGuide({ title = "Setup guide", groups, onEdit, onClose, onChange, pinned = false, className }: SetupGuideProps) {
  const [done, setDone] = useState(
    () => new Set(groups.flatMap((g) => g.tasks.filter((t) => t.done).map((t) => t.id))),
  );
  const firstOpen = groups.find((g) => g.tasks.some((t) => !done.has(t.id)));
  const [open, setOpen] = useState<string | null>(firstOpen?.id ?? null);
  const [minimized, setMinimized] = useState(false);
  // It follows the tasks it's given: when the app marks one done (a setup step finished), the guide ticks it and opens
  // the group with the next one
  const givenDone = groups.flatMap((g) => g.tasks.filter((t) => t.done).map((t) => t.id)).join(",");
  useEffect(() => {
    const next = new Set(givenDone ? givenDone.split(",") : []);
    setDone(next);
    setOpen(groups.find((g) => g.tasks.some((t) => !next.has(t.id)))?.id ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the done ids stand for the groups
  }, [givenDone]);

  const total = groups.reduce((n, g) => n + g.tasks.length, 0);
  const progress = total ? done.size / total : 0;

  const toggle = (group: SetupGroup, id: string) => {
    const next = new Set(done);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setDone(next);
    onChange?.([...next]);
    // A finished group folds away and the next open one unfolds
    if (group.tasks.every((t) => next.has(t.id))) {
      const following = groups.find((g) => g.tasks.some((t) => !next.has(t.id)));
      window.setTimeout(() => setOpen(following?.id ?? null), 420);
    }
  };

  return (
    <>
      <section className={["ui-sg", className].filter(Boolean).join(" ")} aria-label={title}>
        <header className="ui-sg__head">
          <h3 className="ui-sg__title">{title}</h3>
          <div className="ui-sg__actions">
            {onEdit && (
              <button type="button" className="ui-sg__edit" onClick={onEdit}>
                Edit
              </button>
            )}
            {!pinned && <button
              type="button"
              className="ui-sg__icon-btn"
              aria-label={minimized ? "Expand setup guide" : "Minimize setup guide"}
              aria-expanded={!minimized}
              onClick={() => setMinimized((m) => !m)}
            >
              {minimized ? <ExpandIcon /> : <MinimizeIcon />}
            </button>}
            {onClose && !pinned && (
              <button type="button" className="ui-sg__icon-btn" aria-label="Close setup guide" onClick={onClose}>
                <CloseIcon />
              </button>
            )}
          </div>
        </header>

        <span
          className="ui-sg__track"
          role="progressbar"
          aria-label={`${title} progress`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
        >
          <span className="ui-sg__fill" style={{ transform: `scaleX(${progress})` }} />
        </span>

        <div className="ui-sg__body" data-hidden={minimized || undefined}>
          <div className="ui-sg__groups">
            {groups.map((group) => {
              const isOpen = open === group.id;
              const finished = group.tasks.every((t) => done.has(t.id));
              // The first open task is the current one, everything after it waits
              const current = group.tasks.find((t) => !done.has(t.id))?.id;
              const currentIndex = group.tasks.findIndex((t) => t.id === current);
              const panelId = `ui-sg-${group.id}`;
              return (
                <div key={group.id} className="ui-sg__group" data-open={isOpen || undefined}>
                  <button
                    type="button"
                    className="ui-sg__group-head"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => setOpen(isOpen ? null : group.id)}
                  >
                    <span className="ui-sg__group-title" data-done={finished || undefined}>
                      {group.title}
                    </span>
                    <ChevronIcon />
                  </button>
                  <div className="ui-sg__panel" id={panelId} inert={!isOpen}>
                    <ul className="ui-sg__tasks">
                      {group.tasks.map((task, index) => {
                        const isDone = done.has(task.id);
                        const locked = !isDone && currentIndex !== -1 && index > currentIndex;
                        const state = isDone ? "done" : locked ? "locked" : "current";
                        return (
                          <li key={task.id}>
                            <button
                              type="button"
                              className="ui-sg__task"
                              data-state={state}
                              disabled={locked}
                              aria-pressed={isDone}
                              onClick={() => toggle(group, task.id)}
                            >
                              <span className="ui-sg__mark" aria-hidden="true">
                                {state === "done" ? <CheckIcon /> : state === "locked" ? <LockedIcon /> : null}
                              </span>
                              <span className="ui-sg__task-label">{task.label}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </>
  );
}

/* ---------- Icons ---------- */

const ChevronIcon = () => (
  <svg className="ui-sg__chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m4.5 6.25 3.5 3.5 3.5-3.5" />
  </svg>
);

const MinimizeIcon = () => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9.5 2.5v4h4M9.5 6.5l4.5-4.5M6.5 13.5v-4h-4M6.5 9.5 2 14" />
  </svg>
);

const ExpandIcon = () => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M10 2h4v4M14 2 9.5 6.5M6 14H2v-4M2 14l4.5-4.5" />
  </svg>
);

const CloseIcon = () => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
    <path d="m3.5 3.5 9 9M12.5 3.5l-9 9" />
  </svg>
);

const CheckIcon = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true">
    <circle cx="8" cy="8" r="7" fill="currentColor" />
    <path d="m5 8.2 2 2 4-4.2" fill="none" style={{ stroke: "var(--ui-on-ink, #fff)" }} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const LockedIcon = () => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <circle cx="8" cy="8" r="6" />
    <path d="m4 12 8-8" />
  </svg>
);
