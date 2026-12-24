export type SlideTrialEvent = {
  id: string; at: string; action: "open" | "navigate" | "finish" | "resume"; chapter: string; slide: string;
  before: { step: number; completed: number; chapterComplete: boolean; chapter?: string; slide?: string };
  after: { step: number; completed: number; chapterComplete: boolean; chapter?: string; slide?: string }; error?: string;
};
export type SlideTrial = {
  version: 1; id: string; course: string; revision: string; startedAt: string;
  material: Record<string, { path: string; content: string }>;
  exported?: { fingerprint: string; traceId: string; url: string };
  browserChecks?: Array<{ criterion: string; status: "pass" | "fail"; explanation: string }>;
  events: SlideTrialEvent[];
  findings: Array<{ criterion: string; status: "pass" | "fail" | "unassessed"; evidence: string[]; explanation: string }>;
};

/** Observed mechanics only. No model or learning score is inferred from clicks. */
export function scoreSlideTrial(events: SlideTrialEvent[]): SlideTrial["findings"] {
  const finish = events.filter(event => event.action === "finish" && !event.error);
  const navigation = events.filter(event => event.action === "navigate" && !event.error);
  const failures = events.filter(event => event.error);
  const resumes = events.filter(event => event.action === "resume");
  const result = (criterion: string, evidence: SlideTrialEvent[], passes: boolean, explanation: string) => ({
    criterion, status: evidence.length ? passes ? "pass" as const : "fail" as const : "unassessed" as const,
    evidence: evidence.map(event => event.id), explanation,
  });
  return [
    result("Explicit completion", finish, finish.every(event => event.after.chapterComplete && event.after.completed === event.before.completed + (event.before.chapterComplete ? 0 : 1)), "Finish requests must produce confirmed completion; duplicate requests must not add another completed chapter."),
    result("Navigation preserves completion", navigation, navigation.every(event => event.after.completed === event.before.completed), "Moving between slides or chapters must not mark material complete."),
    result("Resume", resumes, resumes.every(event => JSON.stringify(event.after) === JSON.stringify(event.before)), "Reading saved state must preserve the previous confirmed chapter, slide and completion count."),
    result("Failure handling", failures, failures.every(event => JSON.stringify(event.before) === JSON.stringify(event.after)), "A rejected action must preserve confirmed progress."),
    { criterion: "Rendering and prerequisite controls", status: "unassessed", evidence: [], explanation: "Requires the browser trial and its screenshots; server events alone cannot prove visible content or disabled controls." },
    { criterion: "Understanding and teaching quality", status: "unassessed", evidence: [], explanation: "This slides-only trial does not assess learning, Sensei responses or Kyoshi performance." },
  ];
}
