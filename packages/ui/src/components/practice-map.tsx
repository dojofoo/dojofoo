import { useCourseFigure } from "./course-credit";
import { useState } from "react";
import { Button } from "@dojofoo/uix/components/button";
import type { MdxCourse } from "@dojofoo/components/server";
import type { PracticeMap as Measurements } from "@/server/interactive/course-run";

const label = (name: string) => name.replace(/([a-z])([A-Z])/gu, "$1 $2");
const move = (skill: string) => skill.replace("-", " → ");
const tones = {
  above: "text-emerald-500", below: "text-red-500", even: "text-(--muted)", limited: "text-(--muted) opacity-45",
};
const meaning = { above: "Higher accuracy", below: "Lower accuracy", even: "Similar accuracy", limited: "Limited data" };

export function PracticeMap({ map, details, asset, onClose, onAsk, onRevisit }: {
  map: Measurements; details: NonNullable<NonNullable<MdxCourse["practice"]>["map"]>; asset: string;
  onClose(): void; onAsk?(text: string): void; onRevisit?(lesson: string, challenge: string): void;
}) {
  const figure = useCourseFigure(asset);
  const [selected, select] = useState(map.priority);
  const region = map.regions.find(row => row.target === selected) ??
    map.regions.find(row => row.comparison?.relative === "below") ?? map.regions[0];
  const { example, revisit, related } = region;
  const comparable = map.regions.filter(row => row.comparable);
  const average = comparable.reduce((n, row) => n + row.misses, 0) / Math.max(1, comparable.reduce((n, row) => n + row.count, 0));
  const relative = (row: typeof region) => row.comparison?.relative ??
    (!row.comparable || comparable.length < 2 ? "limited" : row.misses / row.count > average ? "below" : "above");
  return <section aria-label={details.title} className="max-h-[55dvh] space-y-2 overflow-y-auto overscroll-contain rounded-xl border border-(--line) bg-(--panel) p-3 text-xs">
    <div className="flex items-center justify-between gap-2">
      <div>
        <h3 className="text-sm font-semibold">{details.title}</h3>
        <p className="text-(--muted)">{map.chapter && map.chapter + " · "}{map.context.replace(".", " · ")}</p>
      </div>
      <Button size="sm" variant="ghost" onClick={onClose}>Close</Button>
    </div>
    <svg role="group" aria-label="Select a practice region" className="mx-auto block aspect-[5/3] w-full max-w-80 fill-current">
      <use href={figure && figure + "#base"} className="text-(--muted) opacity-25" />
      {map.regions.map(row => {
        const name = label(row.target);
        const description = [meaning[relative(row)], row.comparison?.detail].filter(Boolean).join(". ");
        return <g key={row.target} role="button" aria-label={name} aria-description={description}
          aria-pressed={row === region} tabIndex={0} className="group cursor-pointer focus-visible:outline-none"
          onClick={() => select(row.target)} onKeyDown={event => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              event.stopPropagation();
              select(row.target);
            }
          }}>
          <title>{name} · {description}</title>
          <use href={figure && figure + "#" + row.target} strokeWidth="8"
            className={tones[relative(row)] + " group-aria-pressed:stroke-(--text) group-hover:stroke-(--text) group-focus-visible:stroke-(--text)"} />
          {row.comparison?.trend && <use href={figure && figure + "#" + row.target + "-" + row.comparison.trend}
            className="pointer-events-none text-(--panel)" />}
        </g>;
      })}
    </svg>
    <div className="flex flex-wrap justify-center gap-x-3 text-(--muted)">
      <span><span className="text-emerald-500">●</span> Higher accuracy</span>
      <span><span className="text-red-500">●</span> Lower</span><span>● Similar or limited</span>
      {map.regions.some(row => row.comparison?.trend) && <span>↑ Improving · ↓ Slipping · – Steady on repeated moves</span>}
    </div>
    <p className="text-(--muted)">{details.caption}</p>
    <div className="flex items-center justify-between gap-2 border-t border-(--line) pt-2">
      <select aria-label="Practice region" className="rounded-md bg-(--hover) px-2 py-1 font-medium"
        value={region.target} onChange={event => select(event.target.value)}>
        {map.regions.map(row => <option key={row.target} value={row.target}>{label(row.target)}</option>)}
      </select>
      <strong>{(100 * (1 - region.misses / region.count)).toFixed(1)}%</strong>
    </div>
    <div aria-live="polite" className="space-y-1 tabular-nums">
      <p>{region.misses} misses in {region.count} moves{region.medianMs !== null && ` · ${region.medianMs} ms clean median`}</p>
      {region.comparison?.detail && <p>{region.comparison.detail}</p>}
      <p>{move(example.skill)} · {example.misses} misses in {example.count} moves</p>
      {region.note && <p>{region.note}</p>}
      {related && <p>Nearby · {move(related.skill)}{related.target && related.target !== region.target && ` (${label(related.target)})`} · {related.change === "persistent_delay"
        ? `${related.recent.medianMs} ms vs ${related.baseline.medianMs} ms for other moves`
        : `${related.recent.misses} misses in ${related.recent.count} moves`}</p>}
    </div>
    <div className="flex flex-wrap gap-1">
      {onAsk && <Button size="sm" onClick={() => onAsk(`Make a deliberate practice set for my ${label(region.target)} movements, focusing on ${example.skill}.`)}>Practise {label(region.target).toLowerCase()}</Button>}
      {onRevisit && revisit && <Button size="sm" variant="secondary" onClick={() => onRevisit(revisit.lessonId, revisit.challengeId)} title={revisit.title}>Revisit {revisit.challengeTitle}</Button>}
    </div>
  </section>;
}
