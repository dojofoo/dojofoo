# Documentation course and inspectable trials

Status: superseded by [0312](0312-course-mdx-actions.md). Historical implementation and verification below do not satisfy the agreed course structure or hook semantics.

## Goal

Deliver a ready-to-test dojofoo documentation course using the established MDX
component design. Provide introduction, learner, developer and author chapters,
native explicit completion, persisted progress, and a repeatable isolated trial
whose steps and per-criterion findings can be inspected locally and in Langfuse.

## Implementation

- `courses/how-to-run-a-dojo` contains four chapters and twelve slides. Content,
  MDX composition and optional Sensei guidance have separate files. There is no
  required agent conversation or quiz.
- `@dojofoo/course-sdk/testing` parses the declarative `LESSON.mdx` subset with the MDX
  parser and renders native `Slides`. `ChapterProvider` and
  `useChapterCompletion` own finish/retry behavior; the existing progress service
  persists confirmed chapter completion. Legacy JSON courses remain supported.
- Progress writes use an atomic replacement. Completion is idempotent and only
  available on the final slide. Prerequisites can share an introduction without
  forcing learners through developer and author chapters.
- The existing eval panel shows recorded state checks, independent browser
  checks, and unassessed criteria. Findings link to the exact recorded step and
  frozen slide content. Earlier runs remain in `.dojo/reviews/`.
- Explicit Langfuse export sends scoped OTel observations and categorical scores.
  `DO_NOT_TRACK=1` or `true` overrides credentials. Local progress and deliberate
  local recording remain available offline. No source body or raw error text is
  exported; recorded timestamps are distinct from export-span timing.

## Content review

The introduction defines the objects used by the current application. Learner
instructions match the verified navigation, completion and resume behavior.
Developer material points to the actual packages and the Node 24 requirement in
the CLI manifest and CI. Author material describes the implemented declarative
slide subset rather than promising every component in the broader proposal.
Documentation links resolve to source pages through the starter-content test.

This is an orientation course with links to deeper documentation. Mechanical
completion and browser checks are not evidence of human comprehension or Sensei
quality; those criteria stay unassessed.

## Gates

```sh
pnpm install --frozen-lockfile
pnpm build:check
CHECK_CONCURRENCY=2 pnpm check
pnpm --filter @dojofoo/ui test:documentation --built
```

CI uses Node 24. The changed-path tests and packaged browser trial have also been
run on Node 24. The browser trial checks all twelve rendered slides, prerequisites,
explicit finish, a real failed write and retry, repeated completion, reload,
source isolation, absent agent calls, and disabled export with `DO_NOT_TRACK=1`.

## Evidence

- Node 24 packaged trial: `/var/folders/1y/bt_xnlvx77l48my801cxx01m0000gn/T/dojofoo-documentation-trial-VAW97K`.
- Live local review: `http://127.0.0.1:4579/learn/96a44aa3-8d0b-4ea9-a527-5f83b2b72951`.
- Verified app export: <https://cloud.langfuse.com/project/cmxc2zbgp02qxad0j9zwlien7/traces/7e9e26a0ae6b77964726494eabfc2c38>.
- Langfuse returned 27 observations with valid parent links and 11 scores. Two
  state-only criteria remain unassessed; five independent browser checks pass.

No model judge, live dataset, course publication or deployment is part of this delivery.

## Final gate output

```text
Node 24 / pnpm install --frozen-lockfile: passed
pnpm build:check: 6 successful, 6 total
CHECK_CONCURRENCY=2 pnpm check: all passed in 63.2s, 2 at a time
Packaged Node 24 browser trial: passed; 12 slides, 4 chapters, 25 recorded events
Local eval view: 4 state checks and 5 independent browser checks passed
Langfuse API: 27 linked observations and 11 categorical scores returned
Repeated app export: reused the saved trace
```

The local preview runs with `DO_NOT_TRACK=1`. Automatic approval blocked loading
its credential file on the final restart (sensitive-path rule); the earlier
application export is saved and verified. Its link remains in the local report.
The preview and all local evidence work without loading those credentials.

## Correction after visual review

The first implementation incorrectly bypassed the existing learning workspace
with a separate slide-only page. Its passing behavior checks did not establish
that it respected the intended UI. That page has been removed. MDX slides now
use the existing InteractiveCourse controller, AgentChatWorkspace, SlideDeck,
course card, mentor conversation, and eval toolbar.

CSS-class, geometry and serialized-file assertions were removed. Tests cover
observable navigation, completion, persistence, failure recovery and existing
API contracts. Screenshots are visual-review evidence, not style assertions.
The offline browser trial simulates mentor unavailability; it does not assess
mentor responses.

The corrected screenshot is in
`/var/folders/1y/bt_xnlvx77l48my801cxx01m0000gn/T/dojofoo-documentation-trial-iGrHf3/course.png`.
The Tailwind-only migration is not complete and is tracked in
[0114](0114-tailwind-only.md). Earlier visual acceptance claims are superseded by
this correction.

Correction verification on Node 24: local UI 460 passed with one existing expected
failure; UIX 65 passed; production CLI build passed; packaged browser journey
passed. The browser journey checks behavior and records screenshots for manual
review; it does not assert style selectors, geometry or serialized state bytes.
The standalone slide page and its style-oriented render tests were removed.
