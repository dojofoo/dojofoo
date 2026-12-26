import { CSPProvider } from "@base-ui/react/csp-provider";
import { revealScrollbars } from "../lib/scrollbars";
import { HostedUI, type Appearance } from "../lib/hosted-ui";
import { createContentPreferences } from "../lib/content-preferences";
import { createUiPreferences, themeAttributes } from "../lib/ui-preferences";
import { useRef, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";

export function createPreferences({ persist = false } = {}) {
  return { persist, ui: createUiPreferences(persist), content: createContentPreferences(persist) };
}

/** A host may share its preferences with separately mounted settings. Independent roots default to private stores. */
export function HostedRoot({ appearance, children }: {
  appearance: Appearance & { preferences?: ReturnType<typeof createPreferences> };
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => root.current ? revealScrollbars(root.current) : undefined, []);
  const [local] = useState(createPreferences);
  const preferences = appearance.preferences ?? local;
  const { ui } = preferences;
  const current = useSyncExternalStore(ui.subscribe, ui.snapshot, ui.snapshot);
  return <HostedUI.Provider value={{ ...appearance, root, preferences }}>
    <CSPProvider disableStyleElements>
      {/* Keep the theme inside the CSS scope and the mode inside the theme, as for a dark island. */}
      <div data-dojo-root="" data-ui-font="common">
        <div className="contents" {...themeAttributes(current)}>
          <div className={appearance.mode + " contents"} style={{ colorScheme: appearance.mode }}>
            <div ref={root} className="ui-as contents">{children}</div>
          </div>
        </div>
      </div>
    </CSPProvider>
  </HostedUI.Provider>;
}
