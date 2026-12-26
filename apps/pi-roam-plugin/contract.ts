import { oneOf, str } from "@earendil-works/pi-roam/v1";
import { dojoPlugin } from "./plugin.ts";

export const CoursesApp = dojoPlugin.app("app");

export const Avatar = dojoPlugin.preference("avatar", {
  version: 1, schema: str({ max: 262144, pattern: "^(data:image/(png|jpeg);base64,[A-Za-z0-9+/]+=*)?$" }), default: "",
});
export const Appearance = dojoPlugin.preference<"roam" | "dark" | "light">("appearance", {
  version: 1, schema: oneOf("roam", "dark", "light"), default: "roam",
});
