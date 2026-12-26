import "./uix.css";
import type { CSSProperties } from "react";
import { editorSchemes } from "../../packages/uix/src/lib/code-editor-theme";
export { LocalErrorPage } from "../../packages/uix/src/pages/local-error";
export { EditorFrame, EditorTabs } from "../../packages/uix/src/components/editor";
export { editorAppearance } from "../../packages/uix/src/lib/editor-appearance";

export { highlightCode } from "../../packages/uix/src/lib/markdown";
export { CodeBlock } from "../../packages/uix/src/components/code-block";
export { HostedMode, resolveEditorScheme, useUiPreferences, usePageMode } from "../../packages/uix/src/lib/ui-preferences";
export const schemes = { light: editorSchemes[0].light!, dark: editorSchemes[0] };
export function codeColors(mode: keyof typeof schemes) {
  const { theme } = schemes[mode];
  const { colors, tokenColors } = theme as typeof theme & Pick<typeof import("../../packages/uix/src/lib/themes/vercel-light.json"), "colors" | "tokenColors">;
  const token = (scope: string) => tokenColors.find(rule => [rule.scope].flat().includes(scope))?.settings.foreground;
  return {
    "--semantic-color-text-code": colors["editor.foreground"],
    "--semantic-color-text-code-punctuation": colors["editor.foreground"],
    "--semantic-color-text-code-keyword": token("keyword"),
    "--semantic-color-text-code-function": token("entity.name.function"),
    "--semantic-color-text-code-variable": token("support"),
    "--semantic-color-text-code-string": token("string"),
    "--semantic-color-text-code-number": token("constant"),
    "--semantic-color-text-code-type": token("entity.name"),
    "--semantic-color-text-code-comment": token("comment"),
  } as CSSProperties;
}

export { AgentChatWorkspace } from "../../packages/uix/src/containers/learning-workspace";
export { Icon } from "../../packages/uix/src/components/app-shell";
export { AiBrain01Icon, BackIcon, BubbleChatIcon, File02Icon, PictureInPictureOnIcon } from "../../packages/uix/src/lib/icons";
export { CSPProvider } from "@base-ui/react/csp-provider";
export { ComposerSpinner } from "../../packages/uix/src/components/composer";
export { runViewTransition } from "../../packages/uix/src/lib/view-transition";
export { Button } from "../../packages/uix/src/components/button";
export { CommandSearchIcon } from "../../packages/uix/src/components/command-menu";
export { ArrowRight01Icon, Cancel01Icon, Folder01Icon, FolderOpenIcon, Home01Icon, PlusSignIcon, Tick02Icon } from "../../packages/uix/src/lib/icons";
export { ComputerRegular, HistoryRegular } from "@mingcute/react/core-regular";

export { AgentQuestion } from "../../packages/uix/src/components/agent-question";
export { AppearanceSettings } from "../../packages/uix/src/containers/appearance-settings";
export { AvatarUpload } from "../../packages/uix/src/components/arc/avatar-upload/avatar-upload";
