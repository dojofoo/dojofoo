import { useAction, useMe } from "@earendil-works/pi-roam/v1/web";
import { openModalRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { MeModalRoute } from "@earendil-works/pi-roam/v1/web/chrome";
import { usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { useState, type ReactNode } from "react";
import { useRoamMode } from "./navigation.tsx";
import { AppearanceSettings, AvatarUpload, HostedRoot, createPreferences } from "../dist/uix.js";
import { Appearance, Avatar } from "../contract.ts";

export const editorSection = "dojo-appearance";
const openSettings = () => openModalRoute(MeModalRoute, [editorSection]);

export function useAccount() {
  const me = useMe();
  const [avatar] = usePreference(Avatar);
  return me?.kind === "person" ? { name: me.name, avatar: avatar || undefined, openSettings } : undefined;
}

// Pi mounts preference sections separately from the courses app.
const preferences = createPreferences({ persist: true });
export function useAppearance() {
  const defaultMode = useRoamMode();
  const [picked, setPicked] = usePreference(Appearance);
  const prefs = useAction();
  const mode = picked === "roam" ? defaultMode : picked;
  return { mode, preferences, setMode: (next: "light" | "dark") => void prefs.overlap(ctx => setPicked(next, ctx)) };
}

function SettingsContent({ children }: { children: ReactNode }) {
  const appearance = useAppearance();
  return <HostedRoot appearance={appearance}>
    <div className="@container/ui-as-main py-3">{children}</div>
  </HostedRoot>;
}

export function EditorSettings() {
  return <SettingsContent><AppearanceSettings /></SettingsContent>;
}

export function ProfilePhoto() {
  const me = useMe();
  const [avatar, setAvatar] = usePreference(Avatar);
  const prefs = useAction();
  const [error, setError] = useState("");
  async function saveAvatar(image?: Blob) {
    setError("");
    const value = image ? await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(image);
    }) : "";
    const result = await prefs.overlap(ctx => setAvatar(value, ctx));
    if (result.kind === "failed") throw new Error(result.error);
    return value;
  }
  if (me?.kind !== "person") return null;
  return <SettingsContent>
    <AvatarUpload name={me.name} src={avatar || undefined} outputSize={160} onUpload={saveAvatar}
      onRemove={() => void saveAvatar().catch(cause => setError(String(cause)))} />
    {error && <p role="alert">{error}</p>}
  </SettingsContent>;
}
