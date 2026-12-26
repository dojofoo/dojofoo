import { Switch } from "../components/switch";
import { useState } from "react";
import { AppearanceChoices } from "./appearance-choices";
import { CodeEditor, Editor, EditorTabs } from "./editor";
import { useSetPageMode, usePageMode } from "../lib/ui-preferences";

const files = {
  "merge.ts": `type Settings = { theme: string; fontSize?: number };

/** Defaults first, then what the user chose */
export function merge(defaults: Settings, overrides: Partial<Settings>): Settings {
  return { ...defaults, ...overrides };
}

const settings = merge({ theme: "dojofoo", fontSize: 14 }, { fontSize: 16 });
`,
  "merge.test.ts": `import { expect, it } from "vitest";
import { merge } from "./merge";

it("keeps the defaults it isn't given", () => {
  expect(merge({ theme: "dojofoo", fontSize: 14 }, {})).toEqual({ theme: "dojofoo", fontSize: 14 });
});
`,
};

export function ModeSwitch({ className = "" }: { className?: string }) {
  const mode = usePageMode();
  const setPageMode = useSetPageMode();
  return <span className={"inline-flex flex-none items-center gap-2 text-[length:var(--fs-caption)] text-(--muted) " + className}>
    <span aria-hidden="true" className={mode === "light" ? "text-(--ink)" : undefined}>Light</span>
    <Switch checked={mode === "dark"} aria-label="Dark mode" onCheckedChange={dark => setPageMode(dark ? "dark" : "light")} />
    <span aria-hidden="true" className={mode === "dark" ? "text-(--ink)" : undefined}>Dark</span>
  </span>;
}

const tabs = Object.keys(files).map(path => ({ path, label: path }));

export function AppearanceSettings({ layout = "settings" }: { layout?: "settings" | "setup" }) {
  const [file, setFile] = useState<keyof typeof files>("merge.ts");
  return <>
    {layout === "settings" && <ModeSwitch className="mt-3 mb-7" />}
    <div>
      <div className="grid grid-cols-2 gap-x-9 gap-y-4 @max-[621px]/ui-as-main:grid-cols-1">
        <AppearanceChoices layout={layout} />
      </div>
      <div className={"overflow-hidden " + (layout === "settings"
        ? "mt-7 h-[280px] rounded-(--box-radius) border border-(--line)"
        : "-mx-7 mt-5 -mb-1 h-[220px] border-t border-(--fluid-hairline) @max-[621px]/ui-as-main:-mx-[18px]")}>
        <Editor flush className="h-full!" tabs={<EditorTabs mode="learning" label="Preview files" active={file} tabs={tabs} onSelect={(path) => setFile(path as keyof typeof files)} />}>
          <CodeEditor code={files[file]} filePath={`preview/${file}`} language="typescript" lessonApiBase="" readOnly coverage={false} onChange={() => {}} />
        </Editor>
      </div>
    </div>
  </>;
}
