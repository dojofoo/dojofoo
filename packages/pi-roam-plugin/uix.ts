import "./uix.css";
import type { CSSProperties } from "react";
import { editorTokens } from "@dojofoo/uix/lib/code-editor-theme";
export { LocalErrorPage } from "@dojofoo/uix/pages/local-error";
export { EditorFrame, EditorTabs } from "@dojofoo/uix/components/editor";
export { editorAppearance } from "@dojofoo/uix/lib/editor-appearance";

export { highlightCode } from "@dojofoo/uix/lib/markdown";
export { CodeBlock } from "@dojofoo/uix/components/code-block";
export { SearchTarget } from "@dojofoo/uix/lib/shortcuts";
export { HostedRoot, createPreferences } from "@dojofoo/uix/hosted";
export { useEditorScheme, usePageMode } from "@dojofoo/uix/lib/ui-preferences";
export function codeColors(theme: Record<string, unknown>) {
  const colors = theme.colors as Record<string, string>;
  const token = editorTokens(theme);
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

export { AgentChatWorkspace } from "@dojofoo/uix/containers/learning-workspace";
export { courseColor } from "@dojofoo/uix/components/course-card";
export { ChaptersIcon } from "@dojofoo/uix/components/course-authoring-sidebar";
export { Icon } from "@dojofoo/uix/components/app-shell";
export { AiBrain01Icon, BackIcon, BubbleChatIcon, File02Icon, PictureInPictureOnIcon } from "@dojofoo/uix/icons";
export { ComposerSpinner } from "@dojofoo/uix/components/composer";
export { runViewTransition } from "@dojofoo/uix/lib/view-transition";
export { Button } from "@dojofoo/uix/components/button";
export { CommandSearchIcon } from "@dojofoo/uix/components/command-menu";
export { ArrowRight01Icon, Cancel01Icon, Folder01Icon, FolderOpenIcon, Home01Icon, PlusSignIcon, Tick02Icon } from "@dojofoo/uix/icons";
export { ComputerRegular, HistoryRegular } from "@mingcute/react/core-regular";

export { AgentQuestion } from "@dojofoo/uix/components/agent-question";
export { AppearanceSettings } from "@dojofoo/uix/containers/appearance-settings";
export { AvatarUpload } from "@dojofoo/uix/components/arc/avatar-upload/avatar-upload";
export { courseTransport, type MentorProps } from "@dojofoo/ui/hosted/transport";
export { parseCoursePath } from "@dojofoo/ui/hosted/route";
