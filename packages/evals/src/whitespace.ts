import { createScorer } from "@mastra/core/evals";
import { z } from "zod";

// One objective across two contexts. Half-open spans use string indices, so a
// space and a tab can share a group without losing their individual identities.
export const tasks = {
  practice: { lesson: "Whitespace", text: "a \tb c", pattern: /\s+/gu },
  transfer: { lesson: "Whitespace", text: "R---S-T", pattern: /-+/gu },
  later: { lesson: "Log parsing", text: "OK,\t42,,end", pattern: /[,\t]+/gu },
};
const taskId = z.enum(["practice", "transfer", "later"]);
const spans = z.array(z.tuple([z.number().int().nonnegative(), z.number().int().nonnegative()]));
const attempt = z.object({
  task: taskId,
  at: z.iso.datetime(),
  actor: z.enum(["learner", "sensei", "fixture"]),
  help: z.enum(["none", "hint", "worked", "unknown"]),
  exposure: z.enum(["unseen", "seen", "unknown"]),
  spans: spans.nullable(),
}).strict();

type Task = keyof typeof tasks;
type Span = z.infer<typeof spans>[number];

/** Suggested review moves for the author. A wrong answer alone cannot establish why it happened. */
function practiceFeedback(answer: Span[]) {
  const marked = JSON.stringify(answer);
  if (marked === "[[1,2],[4,5]]") return "Check character membership. A space and a tab differ, but both count as whitespace.";
  if (marked === "[[1,2],[2,3],[4,5]]") return "Contrast grouping. In A777B the sevens touch. In A7B7 the B separates them.";
  if (marked === "[[1,3]]") return "The first group is right. Check whether the search continues after the b.";
  return "Ask which characters the learner marked and where they think the first group ends.";
}

const groups = createScorer<Task, Span[]>({
  id: "adjacent-groups-v1", name: "Adjacent groups",
  description: "All matching characters, grouped into maximal adjacent spans in reading order.",
}).generateScore(({ run }) => {
  if (!run.input) throw new Error("Missing whitespace task");
  const { text, pattern } = tasks[run.input];
  const expected = [...text.matchAll(pattern)].map(match => [match.index, match.index + match[0].length]);
  return Number(JSON.stringify(run.output) === JSON.stringify(expected));
});

// Use only a host-recorded, ordered sequence for one learner. The fixture
// suite supplies hypothetical records and can never count as learner data.
export async function reviewWhitespace(input: unknown) {
  const records = z.array(attempt).parse(input);
  const seen = new Set<Task>();
  const results = [];
  let practiceAt: number | undefined;
  let previous = -Infinity;
  for (const record of records) {
    const { task, at, actor, help, exposure, spans } = record;
    const time = Date.parse(at);
    if (time < previous) throw new Error("Attempts must be in time order");
    previous = time;
    const afterPractice = practiceAt !== undefined && time > practiceAt;
    const first = !seen.has(task);
    seen.add(task);
    const eligible = actor === "learner" && spans !== null;
    const score = eligible ? (await groups.run({ input: task, output: spans })).score : null;
    const independent = first && help === "none" && exposure === "unseen" && (task === "practice" || afterPractice);
    results.push({
      task, lesson: tasks[task].lesson, at, actor, help, first, exposure,
      observed: score, independent: independent ? score : null,
      ...(task === "practice" && spans && score === 0 ? { review: practiceFeedback(spans) } : {}),
      elapsedSincePracticeMs: afterPractice ? time - practiceAt! : null,
    });
    if (task === "practice" && eligible) practiceAt = time;
  }
  return results;
}
