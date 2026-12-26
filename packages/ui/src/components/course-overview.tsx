import type { CSSProperties, ReactNode } from "react";
import { Icon } from "@dojofoo/uix/components/app-shell";
import { LessonResourceLink } from "@dojofoo/uix/components/lesson-brief";
import { VideoStage } from "@dojofoo/uix/containers/video-stage";
import { ArrowDown01Icon, Link01Icon, PlusSignIcon } from "@dojofoo/uix/icons";
import type { CourseSection } from "@dojofoo/course-sdk";

type Block = { children: ReactNode };
type Titled = Block & { title: string };

function Overview({ label, title, summary, children }: Block & { label: string; title?: string; summary?: string }) {
  return <article aria-label={label} className="@container mx-auto w-full max-w-4xl text-(--fluid-foreground) wrap-anywhere">
    {(title || summary) && <header className="mx-auto flex max-w-xl flex-col items-center pt-3 pb-7 text-center @min-[32rem]:pt-6 @min-[32rem]:pb-9">
      {title && <h1 className="text-[clamp(2rem,6.6cqi,3.25rem)] leading-[1.08] font-semibold tracking-[-0.045em] text-balance">{title}</h1>}
      {summary && <p className="mt-3 max-w-[46ch] text-base leading-relaxed text-balance text-(--fluid-muted) @min-[38rem]:text-lg">{summary}</p>}
    </header>}
    <div className="space-y-8 @min-[32rem]:space-y-10">{children}</div>
  </article>;
}

function Footer({ children }: Block) {
  return <footer className="flex shrink-0 justify-end border-t border-(--fluid-hairline) px-6 py-3">{children}</footer>;
}

function Header({ children, ratio }: Block & { ratio?: string }) {
  const style = ratio ? { "--course-header-ratio": ratio.replace(":", " / ") } as CSSProperties : undefined;
  return <div style={style} className="overflow-hidden rounded-2xl @min-[32rem]:rounded-3xl [&_img]:aspect-[var(--course-header-ratio,5/2)] [&_img]:object-cover">{children}</div>;
}

function Image({ src, alt, caption }: { src: string; alt: string; caption?: string }) {
  return <figure>
    <img className="block h-auto w-full rounded-2xl" src={src} alt={alt} />
    {caption && <figcaption className="mt-2 text-center text-sm text-(--fluid-muted)">{caption}</figcaption>}
  </figure>;
}

function Video({ src, title }: { src: string; title: string }) {
  return <div className="aspect-[var(--course-header-ratio,16/9)] w-full overflow-hidden rounded-2xl bg-(--surface-1)">
    <VideoStage src={src} title={title} ambient={false} />
  </div>;
}

function Features({ children }: Block) {
  return <ul className="grid gap-5 @min-[32rem]:grid-cols-3 @min-[38rem]:gap-8">{children}</ul>;
}

function Feature({ title, children }: Titled) {
  return <li className="min-w-0">
    <h2 className="text-base leading-snug font-semibold tracking-tight text-balance @min-[38rem]:text-lg">{title}</h2>
    <div className="mt-2 space-y-2 text-pretty [&_p]:my-0 [&_p]:text-[0.9375rem] [&_p]:leading-relaxed">{children}</div>
  </li>;
}

function Description({ children }: Block) {
  return <div className="space-y-4 border-t border-(--fluid-hairline) pt-6 text-pretty [&_h2]:mt-0">{children}</div>;
}

function Curriculum({ section, title = "Curriculum" }: { section: CourseSection; title?: string }) {
  const entries = section.challenges ?? section.children;
  if (!entries.length) return null;
  const unit = section.challenges ? "challenge" : section.kind === "course" ? "chapter" : section.kind === "chapter" ? "lesson" : "slide";
  return <details className="group/outline border-y border-(--fluid-hairline)">
    <summary className="flex cursor-pointer list-none items-center gap-3 py-4 [&::-webkit-details-marker]:hidden">
      <h2 className="flex-1 text-lg font-semibold tracking-tight">{title}</h2>
      <span className="text-sm text-(--fluid-muted)">{entries.length} {unit}{entries.length === 1 ? "" : "s"}</span>
      <span className="motion-safe:transition-transform group-open/outline:rotate-180"><Icon icon={ArrowDown01Icon} size={16} /></span>
    </summary>
    <ol className="space-y-3 pb-5 text-sm">{entries.map((item, index) => {
      const child = section.challenges ? undefined : section.children[index];
      const count = child?.challenges?.length ?? child?.children.length;
      const label = child?.kind === "chapter" ? "lesson" : child?.challenges ? "challenge" : "slide";
      return <li key={item.id} className="flex items-baseline gap-3">
        <span className="font-mono text-xs text-(--fluid-muted)">{child?.marker ?? String(index + 1).padStart(2, "0")}</span>
        <span className="flex-1">{item.title}{child?.optional && <span className="text-(--fluid-muted)"> · Optional</span>}</span>
        {!!count && <span className="text-(--fluid-muted)">{count} {label}{count === 1 ? "" : "s"}</span>}
      </li>;
    })}</ol>
  </details>;
}

function FAQ({ title = "Frequently asked questions", children }: Block & { title?: string }) {
  return <section>
    <h2 className="mb-3 text-xl font-semibold tracking-tight">{title}</h2>
    <div className="divide-y divide-(--fluid-hairline)">{children}</div>
  </section>;
}

function Question({ title, children }: Titled) {
  return <details className="group/question">
    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-medium [&::-webkit-details-marker]:hidden">
      {title}
      <span className="text-(--fluid-muted) motion-safe:transition-transform group-open/question:rotate-45"><Icon icon={PlusSignIcon} size={16} /></span>
    </summary>
    <div className="space-y-3 pb-5 text-pretty [&_p]:my-0">{children}</div>
  </details>;
}

function Link({ href, title, note }: { href: string; title: string; note?: string }) {
  return <div className="-mx-2.5">
    <LessonResourceLink resource={{ href, title, note: note ?? new URL(href).hostname, icon: Link01Icon }} />
  </div>;
}

export const Course = { Overview, Header, Features, Feature, Description, Image, Video, Curriculum, FAQ, Question, Link, Footer };
