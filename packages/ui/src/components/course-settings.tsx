import { Choice, Toggle, type ContentSettingsTab } from "@dojofoo/uix/components/content-settings";
import type { InteractiveSnapshot } from "@/server/interactive/service";

type Settings = Record<string, string | number | boolean | null>;

/** Courses declare labels and values. Native controls stay in the host. */
export function courseSettingsTabs(content: InteractiveSnapshot["structure"], busy: boolean,
  change: (values: Settings) => void): ContentSettingsTab[] {
  const practice = content?.course.practice;
  if (!content?.challenge || !practice || content.lesson?.view?.name !== practice.view ||
      content.state.view === "introduction" || (content.state.assignment?.resume && content.state.assignment.locked)) return [];

  const footer = "Changes restart this challenge.";
  const tabs: ContentSettingsTab[] = Object.entries(practice.settingsTabs ?? {}).map(([label, controls]) => ({
    label, busy, footer,
    onReset: () => change(Object.fromEntries(Object.keys(controls).map(key => [key, practice.settings[key]![0]!]))),
    body: <>{Object.entries(controls).map(([key, title]) => {
      const [scope, name] = key.split(".");
      const choices = practice.settings[key]!;
      const saved = content.preferences?.[scope === "lesson" ? "lesson" : "course"][name!];
      const value = saved !== undefined && choices.includes(saved) ? saved : choices[0]!;
      if (choices.length === 2 && choices.includes(true) && choices.includes(false)) {
        return <Toggle key={key} label={title} checked={value === true} onChange={next => change({ [key]: next })} />;
      }
      return <Choice key={key} label={title} value={String(choices.indexOf(value))}
        options={choices.map((choice, index) => [String(index), String(choice)])}
        onChange={index => change({ [key]: choices[Number(index)]! })} />;
    })}</>,
  }));

  const modifiers = content.modifiers;
  if (modifiers?.length) {
    const active = modifiers.filter(item => item.active).length;
    const available = modifiers.filter(item => !item.disabled);
    tabs.push({
      label: "Difficulty", footer, busy,
      onReset: available.length ? () => change(Object.fromEntries(available.map(item => [`modifier.${item.id}`, null]))) : undefined,
      body: <>
        <div className="mb-3 flex items-center justify-between gap-4">
          <h3 className="text-sm font-medium">Modifiers</h3>
          <output aria-label="Active modifiers" className="text-xs tabular-nums text-(--fluid-muted)">{active} / {modifiers.length}</output>
        </div>
        <div role="meter" aria-label="Difficulty" aria-valuenow={active} aria-valuemin={0} aria-valuemax={modifiers.length}
          className="mb-3 flex gap-1">
          {modifiers.map((item, index) => <span key={item.id} className={`h-1.5 flex-1 rounded-full motion-safe:transition-colors ${index < active ? "bg-(--brand)" : "bg-(--fluid-hairline)"}`} />)}
        </div>
        {modifiers.map(item => <Toggle key={item.id} label={item.label} checked={item.active} disabled={item.disabled}
          note={item.disabled ? "Unavailable for this challenge." : item.note} onChange={next => change({ [`modifier.${item.id}`]: next })} />)}
      </>,
    });
  }
  return tabs;
}
