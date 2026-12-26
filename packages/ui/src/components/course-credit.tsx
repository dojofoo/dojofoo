import { useEffect, useState } from "react";
import { useCourses } from "@/components/course-host";
import type { MdxCourse } from "@dojofoo/components/server";
import { courseAssetUrl } from "@/lib/course-asset-url";

export function CourseCredit({ credit, workspace, course, compact, figure, figureOnly }: {
  credit: NonNullable<MdxCourse["credit"]>; workspace: string; course: string; compact?: boolean; figure?: string; figureOnly?: boolean;
}) {
  const { asset: resolveAsset } = useCourses();
  const asset = (path: string) => courseAssetUrl(path, null, workspace, course, resolveAsset);
  const selected = figure ?? credit.figure ?? "";
  const [file, symbol] = selected.split("#");
  // Changing an external <use> href can leave a blank frame while the browser resolves it.
  const poses = symbol && [...new Set([credit.figure, ...Object.values(credit.frames ?? {}), selected])];
  const sprite = !compact && file && symbol ? asset(file) : undefined;
  const href = useCourseFigure(sprite);
  if (compact) return <img alt={`Inspired by ${credit.name}`} className={credit.icon ? "size-8! rounded-lg" : "h-4 w-auto"} src={asset(credit.icon ?? credit.logo!)} />;
  const size = figureOnly ? "h-28 w-auto" : "h-[var(--figure-height,clamp(2.5rem,7dvh,4.5rem))] w-auto";
  const picture = file && (poses ?
    <svg aria-hidden="true" className={`${size} pointer-events-none aspect-video text-(--brand)`}>
      {poses.map(pose => href && pose?.startsWith(`${file}#`) &&
        <use key={pose} href={`${href}${pose.slice(file.length)}`} className={pose === selected ? "opacity-100" : "opacity-0"} />)}
    </svg> : <img alt="" className={size} src={asset(file)} />);
  if (figureOnly) return picture || null;
  return <div className="flex shrink-0 justify-center">
    {credit.frames && Object.entries(credit.frames).map(([name, path]) => !path.includes("#") &&
      <link key={name} rel="preload" as="image" href={asset(path)} />)}
    <a className="inline-flex items-center gap-3 rounded-xl px-3 py-1 text-xs text-(--muted) hover:bg-(--hover) focus-visible:outline-(--brand)"
      href={credit.url} target="_blank" rel="noopener noreferrer" aria-label={`Inspired by ${credit.name}. Visit ${new URL(credit.url).hostname} (opens in a new tab)`}>
      {picture}
      {credit.logo && <span className="flex flex-col items-start gap-1">Inspired by
        <img alt={credit.name} className="h-6 w-auto rounded-md bg-zinc-900 px-1.5 py-1" src={asset(credit.logo)} />
      </span>}
    </a>
  </div>;
}

export function useCourseFigure(sprite?: string) {
  const figure = useCourses().host?.figure;
  const [signed, setSigned] = useState<string>();
  useEffect(() => {
    if (!figure || !sprite) return;
    let active = true;
    void figure(new URL(sprite).search.slice(1)).then(url => { if (active) setSigned(url); });
    return () => { active = false; };
  }, [sprite, figure]);
  return sprite && figure ? signed : sprite;
}
