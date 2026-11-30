import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { defaultIcons } from "./icon-context";
import { ArticleIcon } from "../icons/article-icon";
import { ChevronDownIcon } from "../icons/chevron-down-icon";
import { CheckmarkIcon } from "../icons/checkmark-icon";

describe("MynaUI icon set", () => {
  it.each(Object.entries(defaultIcons))("%s respects sizing and currentColor", (_, Icon) => {
    const markup = renderToStaticMarkup(<Icon size={16} strokeWidth={2} className="size-4" />);
    expect(markup).toContain('viewBox="0 0 24 24"');
    expect(markup).toContain('width="16"');
    expect(markup).toContain('currentColor');
    expect(markup).toContain('class="size-4"');
  });

  it.each([ArticleIcon, ChevronDownIcon, CheckmarkIcon])("legacy exports use MynaUI geometry", (Icon) => {
    const markup = renderToStaticMarkup(<Icon aria-hidden="true" />);
    expect(markup).toContain('viewBox="0 0 24 24"');
    expect(markup).toContain('aria-hidden="true"');
  });
});
