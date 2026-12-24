import { expect, it } from "vitest";
import { scoreSlideTrial, type SlideTrialEvent } from "./slide-trial";
const event = (action: SlideTrialEvent["action"], before: number, after: number, error?: string): SlideTrialEvent => ({
  id: action, action, at: "2026-12-06T00:00:00Z", chapter: "intro", slide: "summary", error,
  before: { step: 1, completed: before, chapterComplete: before > 0 }, after: { step: 1, completed: after, chapterComplete: after > 0 },
});
it("keeps missing evidence unassessed and rejects navigation or failed writes that add completion", () => {
  expect(scoreSlideTrial([]).every(item => item.status === "unassessed")).toBe(true);
  const findings = scoreSlideTrial([event("navigate", 0, 1), event("finish", 0, 1, "disk full")]);
  expect(findings.find(item => item.criterion.startsWith("Navigation"))?.status).toBe("fail");
  expect(findings.find(item => item.criterion === "Failure handling")?.status).toBe("fail");
  expect(findings.find(item => item.criterion === "Understanding and teaching quality")?.status).toBe("unassessed");
  expect(scoreSlideTrial([event("finish", 1, 2)]).find(item => item.criterion === "Explicit completion")?.status).toBe("fail");
});
