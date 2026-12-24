import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { SlideDeck } from "@dojofoo/uix/components/slide-deck";
export { Course } from "./course-overview";

type Chapter = { id: string; complete: boolean; busy: boolean; error?: string; finish(): Promise<void> };
const ChapterContext = createContext<Chapter | null>(null);

/** Host supplies persistence; the shared component owns pending, retry and finish behavior. */
export function ChapterProvider({ id, complete, onComplete, children }: {
  id: string; complete: boolean; onComplete(): Promise<void>; children?: ReactNode;
}) {
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string>();
  async function finish() {
    if (pending.current || complete || confirmed) return;
    pending.current = true; setBusy(true); setError(undefined);
    try { await onComplete(); setConfirmed(true); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save completion. Try again."); }
    finally { pending.current = false; setBusy(false); }
  }
  return <ChapterContext.Provider value={{ id, complete: complete || confirmed, busy, error, finish }}>{children}</ChapterContext.Provider>;
}

export function useChapterCompletion(): Chapter {
  const chapter = useContext(ChapterContext);
  if (!chapter) throw new Error("Lesson components require a ChapterProvider.");
  return chapter;
}

/** Native rendering target for the authored <Slides /> MDX component. */
export function Slides({ title, step, total, onPrevious, onNext, busy = false, finishLabel = "Finish chapter", children }: {
  title: string; step: number; total: number; onPrevious(): void; onNext(): void; busy?: boolean;
  finishLabel?: string; children?: ReactNode;
}) {
  const chapter = useChapterCompletion();
  const disabled = busy || chapter.busy;
  const last = step === total - 1;
  return <>
    <SlideDeck title={title} testId="course-slides" navigation={{
      current: step + 1, total, busy: disabled, previous: onPrevious,
      next: last ? () => { void chapter.finish(); } : onNext,
      nextDisabled: last && chapter.complete,
      nextLabel: last ? chapter.complete ? "Chapter finished" : chapter.busy ? "Saving…" : finishLabel : "Next slide",
    }}><article data-testid="course-slide">{children}</article></SlideDeck>
    {chapter.error && <p role="alert" className="p-3 text-sm text-[var(--destructive)]">{chapter.error}</p>}
  </>;
}
