import { afterEach, expect, it, vi } from "vitest";
import { exportCourseRun, exportSlideTrial } from "./telemetry";
import type { SlideTrial } from "../../lib/slide-trial";

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });
it.each(["1", "true"])("does not initialize or export a course report with DO_NOT_TRACK=%s", async value => {
  vi.stubEnv("DO_NOT_TRACK", value);
  vi.stubEnv("LANGFUSE_PUBLIC_KEY", "pk-lf-test");
  vi.stubEnv("LANGFUSE_SECRET_KEY", "sk-lf-test");
  vi.stubEnv("LANGFUSE_BASE_URL", "https://example.invalid");
  const fetch = vi.spyOn(globalThis, "fetch");
  expect(await exportSlideTrial({} as SlideTrial)).toEqual({ status: "disabled" });
  expect(await exportCourseRun({} as never)).toEqual({ status: "disabled" });
  expect(fetch).not.toHaveBeenCalled();
});
