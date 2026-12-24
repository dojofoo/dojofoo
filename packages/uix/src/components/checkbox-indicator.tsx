"use client";

import { motion, useReducedMotion, type Transition } from "motion/react";

// UIArc checkbox visual (https://uiarc.dev/components/checkbox). The enclosing
// row owns the action and reports completion, so this mark has no separate tab stop.
const checkPath = "M4.25 9.25 L7.25 12.25 L13.75 5.75";
const dashPath = "M4.75 9 L9 9 L13.25 9";
const snappy = { type: "spring", visualDuration: 0.2, bounce: 0 } as const;
const morph = { type: "spring", visualDuration: 0.3, bounce: 0 } as const;

export function CheckboxIndicator({ checked }: { checked: boolean | "indeterminate" }) {
  const reduced = useReducedMotion();
  const on = checked !== false;
  const fade: Transition = { duration: on ? 0.1 : 0.15, ease: [0.22, 1, 0.36, 1] };
  return <span aria-hidden="true" data-checked={on}
    className="relative block size-[18px] shrink-0 rounded-[5px] border border-(--muted)/60 bg-(--surface-1) transition-[border-color,transform] group-hover:border-(--text) group-active:scale-95 data-[checked=true]:border-(--brand) motion-reduce:transform-none motion-reduce:transition-none">
    <motion.span className="absolute -inset-px rounded-[inherit] bg-(--brand)" initial={false}
      animate={{ opacity: on ? 1 : 0, scale: on ? 1 : .6 }} transition={reduced ? { duration: 0 } : { scale: snappy, opacity: fade }} />
    <svg className="absolute -inset-px size-[18px] overflow-visible text-white" viewBox="0 0 18 18" fill="none" focusable="false">
      <motion.path initial={false} animate={{ d: checked === "indeterminate" ? dashPath : checkPath, pathLength: on ? 1 : 0, opacity: on ? 1 : 0 }}
        transition={reduced ? { duration: 0 } : { d: morph, pathLength: snappy, opacity: fade }}
        stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </span>;
}
