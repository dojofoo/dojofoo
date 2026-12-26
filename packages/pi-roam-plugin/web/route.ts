import { parseCoursePath } from "../dist/uix.js";
import { type RouteShape } from "@earendil-works/pi-roam/v1/web";

// Dojo owns the entire piece. There is no nested Roam view to disambiguate.
export const courseRoute: RouteShape<string> = {
  parse(parts) {
    const value = parseCoursePath(parts);
    return value ? { value, inner: [] } : undefined;
  },
  format: path => path.split("/").filter(Boolean),
};
