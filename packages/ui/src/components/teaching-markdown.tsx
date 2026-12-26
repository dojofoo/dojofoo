import { useCourses } from "@/components/course-host";
import { ShikiMagicMovePrecompiled } from "@shikijs/magic-move/react";
import { mermaid } from "@streamdown/mermaid";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@dojofoo/uix/components/button";
import { Icon } from "@dojofoo/uix/components/app-shell";
import { ArrowLeft01Icon, ArrowRight01Icon } from "@dojofoo/uix/icons";
import parse, { domToReact, Element, type DOMNode, type HTMLReactParserOptions } from "html-react-parser";
import { Streamdown } from "streamdown";
import type { TeachingBlock } from "../lib/teaching-document";
import { Tooltip, TooltipProvider } from "./ui/tooltip";
import "@shikijs/magic-move/style.css";
import "@shikijs/twoslash/style-rich.css";
import "katex/dist/katex.min.css";
import "./teaching-markdown.css";

export function TeachingMarkdown({ source, basePath = null, workspaceId = "", courseId, diagrams = true, prepared }: { source: string; basePath?: string | null; workspaceId?: string; courseId?: string; diagrams?: boolean; prepared?: TeachingBlock[] }) {
  const { request: courseRequest } = useCourses();
  const request = JSON.stringify({ source, basePath, workspaceId, courseId });
  const [result, setResult] = useState<{ request: string; blocks?: TeachingBlock[]; error?: string }>();
  useEffect(() => {
    if (prepared) return;
    const controller = new AbortController();
    courseRequest("/api/teaching/preview", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: request, signal: controller.signal,
    }).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to render lesson content.");
      if (!controller.signal.aborted) setResult({ request, blocks: data.blocks });
    }).catch((cause) => {
      if (!controller.signal.aborted) setResult({ request, error: String(cause.message || cause) });
    });
    return () => controller.abort();
  }, [request, prepared]);
  if (prepared) return <TeachingDocument key={request} blocks={diagrams ? prepared : prepared.filter(block => block.type !== "diagram")} />;
  if (result?.request !== request) return <p role="status">Preparing preview…</p>;
  if (result.error) return <p role="alert">{result.error}</p>;
  return <TeachingDocument key={request} blocks={diagrams ? result.blocks ?? [] : (result.blocks ?? []).filter(block => block.type !== "diagram")} />;
}

export function TeachingDocument({ blocks }: { blocks: TeachingBlock[] }) {
  return <TooltipProvider><div className="teaching-markdown space-y-5">{blocks.map((block, index) => {
    if (block.type === "diagram") return <Streamdown key={index} plugins={{ mermaid }}>{`\`\`\`mermaid\n${block.source}\n\`\`\``}</Streamdown>;
    if (block.type === "code-steps") return <CodeSteps key={index} steps={block.steps} />;
    return <TeachingHtml key={index} html={block.html} />;
  })}</div></TooltipProvider>;
}

const popupOptions = (asset: (path: string) => string): HTMLReactParserOptions => ({
  replace(node) {
    if (!(node instanceof Element)) return;
    for (const key of ["src", "href"]) {
      const path = node.attribs[key];
      if (path?.startsWith("/api/interactive/asset?")) node.attribs[key] = asset(path);
    }
    if (!node.attribs.class?.split(" ").includes("twoslash-hover")) return;
    const popup = node.children.find((child) => child instanceof Element && child.attribs.class?.includes("twoslash-popup-container"));
    if (!(popup instanceof Element)) return;
    return <Tooltip className="teaching-markdown twoslash max-w-[min(36rem,80vw)] rounded-none border border-border bg-background p-3 text-foreground shadow-surface-4" content={domToReact(popup.children as DOMNode[])}>
      <span className="twoslash-hover" tabIndex={0}>{domToReact(node.children.filter((child) => child !== popup) as DOMNode[])}</span>
    </Tooltip>;
  },
});

function TeachingHtml({ html }: { html: string }) {
  const { asset } = useCourses();
  // Parse only compiler output; authored HTML remains escaped by Markdown Exit.
  const content = useMemo(() => parse(html, popupOptions(asset)), [html, asset]);
  return <div>{content}</div>;
}

function CodeSteps({ steps }: { steps: Extract<TeachingBlock, { type: "code-steps" }>['steps'] }) {
  const [step, setStep] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(true);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const current = Math.min(step, steps.length - 1);
  if (!steps.length) return null;
  return <figure aria-label="Animated code example" className="min-w-0 overflow-hidden rounded-[var(--box-radius)] shadow-[var(--box-shadow)]" style={{ background: steps[current].bg, color: steps[current].fg }}>
    <div className="overflow-x-auto p-4"><ShikiMagicMovePrecompiled steps={steps} step={current} animate={!reducedMotion} options={{ duration: 450 }} /></div>
    <figcaption className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 border-t border-[var(--fluid-hairline)] bg-[var(--surface-3)] px-2 py-1.5 text-[var(--fluid-muted)]">
      <Button size="sm" variant="secondary" className="justify-self-start" disabled={current === 0} onClick={() => setStep(current - 1)} icon={<Icon icon={ArrowLeft01Icon} size={14} />}>Previous</Button>
      <span className="text-[length:var(--fs-caption)] tabular-nums" aria-live="polite">Step {current + 1} of {steps.length}</span>
      <Button size="sm" variant="secondary" className="justify-self-end" disabled={current === steps.length - 1} onClick={() => setStep(current + 1)} iconRight={<Icon icon={ArrowRight01Icon} size={14} />}>Next</Button>
    </figcaption>
  </figure>;
}
