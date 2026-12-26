import { editorTokens } from "../lib/code-editor-theme";
import { editorSchemes, uiThemes, useEditorScheme, useSetUiPreferences, useUiPreferences } from "../lib/ui-preferences";

/** A scheme's own colors for its swatches: its keyword, string and function colors */
function schemeSwatches(theme: Record<string, unknown>) {
  const find = editorTokens(theme);
  return [find("keyword") ?? find("storage"), find("string"), find("entity.name.function") ?? find("support.function") ?? find("entity.name") ?? find("entity")].filter(Boolean) as string[];
}

type Layout = "brief" | "settings" | "setup";

type Option<Id> = { id: Id; label: string; note: string; swatches: string[] };

function Choices<Id extends string>({ label, options, selected, layout, onChange }: {
  label: string; options: Option<Id>[]; selected: Id; layout: Layout; onChange(id: Id): void;
}) {
  const brief = layout === "brief";
  return (
    <section className={brief ? "ui-as-brief__section" : "flex flex-col gap-1"} role="radiogroup" aria-label={label}>
      <span className={brief ? "ui-as-brief__label" : "ui-as-brief__label pb-1.5!"}>{label}</span>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          role="radio"
          aria-checked={selected === option.id}
          className={layout === "settings" ? "ui-as-brief__option mx-0!" : "ui-as-brief__option"}
          onClick={() => onChange(option.id)}
        >
          <span className="ui-as-brief__radio" aria-hidden="true" />
          <span className="ui-as-brief__name">
            {option.label}
            {brief && <small>{option.note}</small>}
          </span>
          <span className="ui-as-brief__swatches" aria-hidden="true">
            {option.swatches.map((color, i) => (
              <i key={i} style={{ background: color }} />
            ))}
          </span>
        </button>
      ))}
    </section>
  );
}

export function AppearanceChoices({ layout }: { layout: Layout }) {
  const { theme, editorScheme } = useUiPreferences();
  const set = useSetUiPreferences();
  const current = useEditorScheme();
  const options = [
    { id: "match" as const, label: "Auto", note: "Now " + current.label, swatches: [] },
    ...editorSchemes.map(scheme => ({
      id: scheme.id, label: scheme.label, swatches: schemeSwatches(scheme.theme),
      note: scheme.light ? "Light and dark, with the page" : scheme.type === "dark" ? "Dark" : "Light",
    })),
  ];
  return <>
    <Choices label="Theme" options={uiThemes} selected={theme} layout={layout} onChange={theme => set({ theme })} />
    <Choices label="Color scheme" options={options} selected={editorScheme} layout={layout} onChange={editorScheme => set({ editorScheme })} />
  </>;
}
