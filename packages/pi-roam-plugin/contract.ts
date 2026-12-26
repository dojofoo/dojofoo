import { defineSummary, num, obj, oneOf, opt, str } from "@earendil-works/pi-roam/v1";
import { dojoPlugin } from "./plugin.ts";

export const Folder = dojoPlugin.workspace("folder", { leaf: false, input: obj({}),
  summary: defineSummary({ version: 1, fields: [], schema: obj({ course: str(), color: opt(str()), hue: opt(num()) }) }),
});
export const CoursesApp = dojoPlugin.app("app");

export const Avatar = dojoPlugin.preference("avatar", {
  version: 1, schema: str({ max: 262144, pattern: "^(data:image/(png|jpeg);base64,[A-Za-z0-9+/]+=*)?$" }), default: "",
});
export const Appearance = dojoPlugin.preference<"roam" | "dark" | "light">("appearance", {
  version: 1, schema: oneOf("roam", "dark", "light"), default: "roam",
});
