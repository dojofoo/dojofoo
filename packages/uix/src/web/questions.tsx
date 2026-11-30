import { ChevronDown } from "lucide-react";
import { Accordion } from "radix-ui";
import { cn } from "../lib/utils";
import { questions } from "./seo";

/** The questions people ask about Dojo.foo (seo.ts's confirmed ones): a heading and its line beside an accordion. The
    comparison pages end with them, the home page too; FAQPage data on the same page names the same questions. */
export function SiteQuestions({ intro, className }: { intro: string; className?: string }) {
  return (
    <section aria-labelledby="questions" className={cn("grid gap-8 min-[768px]:grid-cols-[2fr_3fr] min-[768px]:gap-12", className)}>
      <div className="[&_p]:mt-3 [&_p]:text-base [&_p]:leading-[1.6] [&_p]:text-balance [&_p]:text-(--muted)">
        <h2 id="questions">Questions</h2>
        <p>{intro}</p>
      </div>
      <QuestionAccordion items={questions.filter((item) => item.status === "confirmed")} />
    </section>
  );
}

/** One open answer at a time. Every answer stays in the page's HTML (forceMount), so crawlers read it and the FAQPage data
    matches it; a closed one folds to no height and leaves the accessibility tree once it has folded */
export function QuestionAccordion({ items }: { items: Array<{ question: string; answer: string }> }) {
  return (
    <Accordion.Root type="single" collapsible className="grid gap-1">
      <style href="ui-faq" precedence="default">{css}</style>
      {items.map((item, index) => (
        <Accordion.Item data-faq-item="" key={index} value={String(index)} className="rounded-[calc(14px*var(--squircle-factor,1))] transition-[background-color,box-shadow] duration-200 ease-[ease] data-[state=open]:bg-(--card) data-[state=open]:shadow-(--shadow-3)">
          <Accordion.Header className="m-0 flex">
            <Accordion.Trigger data-faq-trigger="" className="flex flex-1 cursor-pointer items-start justify-between gap-4 border-0 bg-transparent px-6 py-4 text-left text-base font-medium text-(--ink) [&_svg]:mt-1 [&_svg]:size-4 [&_svg]:flex-none [&_svg]:text-(--muted) [&_svg]:transition-transform [&_svg]:duration-200 [&_svg]:ease-[ease] hover:[&_svg]:translate-y-0.5 data-[state=open]:[&_svg]:translate-y-0 data-[state=open]:[&_svg]:rotate-180">
              {item.question}
              <ChevronDown aria-hidden="true" />
            </Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Content forceMount data-faq-answer="" className="ui-faq__answer">
            <div><p>{item.answer}</p></div>
          </Accordion.Content>
        </Accordion.Item>
      ))}
    </Accordion.Root>
  );
}

/* The fold is a grid row going from 0fr to 1fr on the answer's inner grid: Radix zeroes transitions on the content element
   itself while it measures, so the transition lives one level down, and it runs both ways */
const css = /* css */ `
.ui-faq__answer > div { display: grid; grid-template-rows: 0fr; visibility: hidden; transition: grid-template-rows 180ms ease, visibility 0s 180ms; }
.ui-faq__answer[data-state="open"] > div { grid-template-rows: 1fr; visibility: visible; transition: grid-template-rows 220ms cubic-bezier(.16, 1, .3, 1); }
.ui-faq__answer p { overflow: hidden; min-height: 0; margin: 0; padding: 0 24px; color: var(--muted); font-size: 16px; line-height: 1.6; }
.ui-faq__answer p::after { content: ""; display: block; height: 18px; }
@media (prefers-reduced-motion: reduce) { .ui-faq__answer > div { transition: none; } }
`;
