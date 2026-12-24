import { expect, it } from "vitest";
import { reviewWhitespace } from "./whitespace";

// Synthetic controls. A submitted answer marks half-open spans, never the solution code.
const practice = { task: "practice", actor: "learner", at: "2026-01-01T10:00:00Z",
  exposure: "unseen", help: "hint", spans: [[1, 3], [4, 5]] };
const transfer = { ...practice, task: "transfer", at: "2026-01-01T10:05:00Z", help: "none", spans: [[1, 4], [5, 6]] };
const later = { ...transfer, task: "later", at: "2026-01-08T10:00:00Z", spans: [[2, 4], [6, 8]] };

it("distinguishes assisted grouping, independent use with hyphens and later use with mixed log separators", async () => {
  expect(await reviewWhitespace([practice, transfer, later])).toMatchObject([
    { observed: 1, independent: null },
    { observed: 1, independent: 1 },
    { observed: 1, independent: 1, elapsedSincePracticeMs: 7 * 86400000 },
  ]);
});

it.each([
  { spans: [[1, 2], [4, 5]], gap: "membership" },
  { spans: [[1, 2], [2, 3], [4, 5]], gap: "grouping" },
  { spans: [[1, 3]], gap: "continues" },
])("suggests a different teaching move for $gap", async ({ spans, gap }) => {
  expect(await reviewWhitespace([{ ...practice, spans }])).toMatchObject([{ observed: 0, review: expect.stringContaining(gap) }]);
});

it("keeps the first transfer error even after a correct retry", async () => {
  const wrong = { ...transfer, spans: [[1, 2], [2, 3], [3, 4], [5, 6]] };
  expect(await reviewWhitespace([practice, wrong, transfer])).toMatchObject([
    { observed: 1 }, { independent: 0 }, { observed: 1, independent: null },
  ]);
});

it.each([{ actor: "fixture" }, { actor: "sensei" }, { help: "worked" }, { help: "unknown" }, { exposure: "seen" },
  { exposure: "unknown" }, { spans: null }])("leaves independent transfer unassessed for %j", async partial => {
  const results = await reviewWhitespace([practice, { ...transfer, ...partial }]);
  expect(results[1].independent).toBeNull();
});

it("requires an earlier learner attempt and preserves missing evidence", async () => {
  expect(await reviewWhitespace([])).toEqual([]);
  expect(await reviewWhitespace([{ ...practice, actor: "fixture" }, later])).toMatchObject([
    { observed: null }, { independent: null, elapsedSincePracticeMs: null },
  ]);
  await expect(reviewWhitespace([later, practice])).rejects.toThrow("time order");
});
