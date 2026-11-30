import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ThinkingIndicator } from "./thinking-indicator";

it("announces its label as a status and shows the elapsed time", () => {
  const html = renderToStaticMarkup(<ThinkingIndicator label="Thinking" elapsed="3s" />);
  expect(html).toContain('role="status"');
  expect(html).toContain('aria-hidden="true"');
  expect(html).toContain("Thinking");
  expect(html).toContain("3s");
});
