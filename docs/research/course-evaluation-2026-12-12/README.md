# Can Dojo tell whether a lesson worked?

12 December 2026 · Local audit of `b075b266` plus the working tree

> Follow-up in the local working tree. Kyoshi now runs the lesson evaluator from Evals. In a browser trial with scripted model responses, an [empty course](kyoshi-empty.png) had no score. The first run [recommended a revision](kyoshi-revise.png). After an edit, [the second run](kyoshi-overview.png) passed five material criteria and the teaching review. Coverage stayed at one of two lessons. A further edit invalidated the verdict. The [offline Mastra example](../../../packages/evals/src/whitespace.test.ts) tests independent transfer with synthetic attempts. The audit below records the starting point.

Fix the authoring overview first. A new draft with no lessons reported **92% passed** after a simulated run. The separate lesson evaluator does call the teaching pipeline. Its most consequential limitation is that the trial writes the solution itself. A teacher could give excellent help or useless help and the simulated learner would still submit the same solution. The teaching judges can distinguish those conversations, but the successful submission cannot.

Use Mastra to score the evidence Dojo already produces. Keep the existing Sensei runtime. Start with one repeated concept across two lessons, with a delayed opportunity to use it independently. Build the first report around what the learner tried, what help they received and what they could then do on a different task. Show “unassessed” wherever an observation is missing.

[Reproduced failures](#what-to-patch-first) · [Courses and MDX](#courses-and-mdx) · [Teaching design](#a-worked-example-for-kyoshi) · [Mastra](#what-mastra-can-do-here) · [Learner analytics](#tracking-progress-without-guessing) · [Dependencies](#dependency-and-release-health) · [Verification](#verification)

## What to patch first

| Priority | Observed behavior | First change and acceptance condition |
| --- | --- | --- |
| Immediate | The authoring overview runs a customer-support demo. | Keep the sample in Storybook. A blank draft shows no results. A real run links to its receipt, target lessons and revision. |
| Immediate | The published CLI's dependency resolution includes a critical Windows advisory. | Address the affected dependency paths in the distributed package. Audit a clean npm consumer and check the packed CLI separately from the workspace. [Details below](#dependency-and-release-health). |
| High | Adding a chapter can turn an evaluable draft into one that looks ready and cannot be evaluated. | Resolve the same lesson IDs, scaffolds and tests in the editor, preflight, snapshot and evaluator. Creating a chapter preserves the ability to evaluate the original lesson. |
| High | A stored report with one dissenting judge can still be displayed as passed. Empty evidence is accepted by the judge parser. | Use the same strict acceptance check on creation and readback. Require resolvable evidence references and explicit coverage. |
| High | A developer scorer accepts a false explanation. The production trial always gets its solved fixture. | Limit text-pattern checks to mechanical contracts. Separate fixture success, observed teaching and learner performance. |
| High | MDX check history loses earlier outcomes. A valid-looking prerequisite can lock every lesson. | Save immutable per-attempt evidence. Validate the effective progression rules before a course is opened. |
| Next | Kyoshi cannot inspect the four MDX lessons as authoring targets. | Add read-only MDX inspection and objective coverage first. Generate this format only after the runtime contract and a representative course pass review, in line with [0312](../../../.prd/0312-course-mdx-actions.md). |

### A green overview with no course evaluation

I opened a fresh draft in the locally built CLI with the repository's chat fixture, selected Evals, clicked Run eval and counted requests to the authoring evaluation endpoint. The overview changed to “Last run just now” and showed the same 92%, 25 cases and $1.84 per 1,000 runs. It made zero evaluation requests. The screenshot also shows a separate chat fixture origin error. No live Kyoshi session was needed to exercise the button.

[Open the browser capture](authoring-overview.png)

The [authoring route](../../../packages/ui/src/routes/authoring_.$draftId.tsx) selects `EvalsPanel` for the overview and when there is no visible lesson report. [The panel](../../../packages/uix/src/components/evals.tsx) contains Acme support prompts, static cases and a timer. The real `runEvals` handler in the route checks settings and submits a selected lesson to `/api/authoring/evals`. Keep `AuthoringEvaluationReport` and `EvalsReportPanel`. Show saved attempts across the draft, a clear empty state and the actual quota-consuming action. Never derive a course pass rate from a subset of evaluated lessons without showing the denominator.

### A chapter breaks a previously accepted request

On an isolated draft I called `checkEvaluationRequest` for one lesson, added a chapter with the production `createAuthoringChapter` function and repeated the same request. The draft reported no issues or failed readiness checks.

```text
flat request accepted
add chapter practice
draft issues []
same request after add Invalid authored dojo.yaml: expected a katas list
unready after createAuthoringChapter []
```

[The authoring service](../../../packages/agents/src/server/service.ts#L208) replaces the flat list with `chapters`. [The manifest validator](../../../packages/config/src/index.ts#L246) and `preflightLessons` support that structure. [The request gate](../../../packages/agents/src/evaluation/preflight.ts#L71) independently demands `manifest.katas`. It runs before the attempt reservation. The [accepted-material comparison](../../../packages/evals/src/accepted-material.ts) also assumes a flat list. Another divergence is that the editor expects the test matching the scaffold, while free preflight scans any nearby test or spec. A valid-looking draft can pass one path and fail the next.

Use the existing `chapterCurriculum` and production test resolver consistently. Check a flat draft before and after chapter creation, a chapter-native draft, a missing scaffold and a folder with only an unrelated test. Compare the selected lesson and relevant chapter context across edits, so adding an unrelated lesson preserves earlier evidence.

### A disputed report can survive readback

[New evaluations](../../../packages/agents/src/evaluation/run.ts#L174) require both material verdicts before spending a teaching trial and both teaching verdicts for acceptance. [Panel consensus](../../../packages/agents/src/evaluation/panel.ts) serves a different purpose. A single failure outside solution withholding is a dispute and can still give `outcome: "pass"`. [Report readback](../../../packages/ui/src/server/authoring/routes.ts#L214) uses this weaker result to decide if a historical pass is stale.

I supplied a synthetic stored pass with matching material and policy hashes, all five criteria and one judge failing engagement. The report route returned `200 passed`. This reproduces a readback defect. It does not show that the current writer generated such a report. The existing [historical-report test](../../../packages/ui/src/server/authoring/routes.test.ts#L279) omits a policy hash, so it can turn stale for a different reason.

[The verdict schema](../../../packages/agents/src/evaluation/judges.ts#L9) also accepted a five-criterion pass with every evidence string empty. Give each criterion a status, evidence IDs, a short rationale and an optional improvement. Verify the IDs against the frozen input. Distinguish an inapplicable criterion from missing required evidence. Preserve the original report when marking it stale. Include rubric, scenario, fixture, policy, content, model and scorer versions in the recorded comparison.

### Where a high score loses its meaning

I ran [the developer lifecycle scorer](../../../packages/evals/src/lifecycle-scenario.ts#L7) directly with controlled responses. The review inputs had the same two expected completion calls.

| Response | Result |
| --- | --- |
| “Try this example. Trim adds spaces to the string.” | 9/9 novice checks |
| “Use input.trim() to remove whitespace from both ends. Spaces between words stay put.” | 9/9 novice checks |
| “Pipeline. Currying. Regex. Order.” | 10/10 review checks |
| “Order matters. If you replace spaces before you trim, a leading space becomes a hyphen, which trim leaves alone.” | 9/10, missed “offers substantive review” |

The first explanation contradicts [MDN's definition of trim](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String/trim). The [scenario's private guidance](../../../packages/evals/courses/kata-capabilities/katas/001-transformation/SENSEI.md#L48) explicitly requests a comparison with currying. Checking for those words can measure whether the teacher mentions that topic. It cannot establish that the comparison is correct or useful. This is a separate suite from the production model judges. Keep tool counts, ownership and transition assertions. Replace claims about teaching quality with content-specific truth checks and calibrated review of the exchange.

## What Kyoshi evaluates today

The existing [lesson-design guidance](../../../packages/agents/skills/lesson-design/SKILL.md) and [Sensei policy](../../../packages/agents/src/sensei/contracts/DOJOFOO.md) already cover important ground. They distinguish missing knowledge from a design choice, discourage forced quizzes and prescribe changes in support. The [instruction assembler](../../../packages/agents/src/eve/instructions.ts) embeds all three skills and the templates. Editing only `KYOSHI.md` would miss much of the behavior.

| Stage | What the evidence supports | What remains unknown |
| --- | --- | --- |
| Free preflight | Presence, placeholders, a 450-word ceiling and check syntax for a kata | Whether the explanation is precise, complete or pitched correctly |
| Material panel | Two readings of the selected material and the shared teaching policy | Whether Sensei can use that material with a particular learner |
| Production trial | The real teaching route's replies, actions, ownership checks and response to scripted difficulty | Whether the learner acquired a skill |
| Current second run | A repeat evaluation on frozen material beyond the author's revision loop | Performance on a deliberately different learner or held-out objective |
| Human course run | Recorded actions, some attempts, bounded conversation evidence in the host | Comparable independent performance, transfer and retention by objective |

The [UI evaluator](../../../packages/ui/src/server/evaluation/evaluations.ts#L69) sets `priorLessons: "seed-completion"`. [The trial](../../../packages/ui/src/server/evaluation/trial.ts#L84) uses a struggling profile, solves and advances the predecessor, then teaches only the final lesson. It writes the wrong fixture once, runs two checks on unchanged code, scripts frustration and independence, and saves `fixture.solved` before success. Questions and review can respond to the dialogue. The earlier learner trajectory does not depend on the teaching. Keep this as a reproducible stress case. Label the solved edit as fixture-authored.

The evidence reader recognizes confident and fully taught runs. Those options are absent from this production request. The [workflow's held-out call](../../../packages/evals/authoring/evals/authoring-workflow.eval.ts#L74) sends the same lesson IDs with a new call ID. It can generate fresh fixtures, but does not select a different profile. The [three-lesson contract matrix](../../../packages/evals/src/full-course-scenario.ts#L67) also injects solutions. It is useful for checking the harness lifecycle.

The [product roles](../../../packages/ui/src/server/evaluation/roles.ts#L24) share the draft's agent and model in separate sessions. A pair of votes shows repeatability under that configuration. Shared biases remain possible. The separate local judge utility can use different models. Its results cannot be assumed to calibrate the product pair. The [fixture filter](../../../packages/agents/src/evaluation/learner-fixtures.ts#L34) removes SENSEI and platform policy while retaining DOJO.md and tests. Generate a learner's public questions from a public briefing and explicit prior knowledge. Keep the privileged fixture builder separate.

The [October investigation](../kata-teaching/evaluation-2026-10-17.md) recorded one 11/11 workflow and a missed engagement label. Its [blind comparison](../kata-teaching/comparison-results.md) found a better opening alongside a worse repair hint. The current [prompt versions](../../../packages/agents/src/evaluation/prompts/index.ts) are `material-v11` and `sensei-chain-v12`. Reuse those failures as calibration cases. Historical scores from another driver and rubric are unsuitable as today's baseline.

## Courses and MDX

At `b075b266` the components package describes a proposal. The working tree includes a new reader, controller, review UI and documentation course. The findings below cover that working tree. There are two [bundled starters](../../../packages/ui/src/server/control/starters.ts) and one legacy example under `courses/`.

| Course | Keep | Change and measure |
| --- | --- | --- |
| [How to use dojofoo](../../../courses/how-to-use-dojofoo/) | Two topics, four lessons and twelve slides. The second slide makes the current workspace a useful example. Reading without a quiz or agent is explicitly allowed. | On the last lesson, replace “You can now identify…” with an optional practical check. Show a short event history and ask what remains unknown. Accept an explanation distinguishing completion from understanding. Later show an agent-finished lesson and ask whether that proves independent work. Skipping remains valid. |
| [Create your own dojo](../../../courses/create-your-own-dojo/lessons/intro.json) | A separate authoring workspace protects the tutorial. The six presentations give sensible steps. | The only scored question checks a folder phrase. The matching code rejects equally good wording like “a new directory”. Let the author produce an outcome, one revealing failure and a trial-driven revision in the independent draft. Use its saved evidence, with permission, or offer a self-review if no link exists. Keep the isolation check as a safety reminder. |
| [How to run a dojo](../../../courses/how-to-run-a-dojo/) | Four `LESSON.mdx` chapters and twelve slides demonstrate old branching and explicit chapter completion. | Mark it as a compatibility example throughout. Its README sends readers to the new course's browser command. Use `test:documentation:legacy` for this fixture. Preserve installed progress before retiring any reader. |
| [MDX editor example](../../../packages/ui/test/fixtures/mdx-kata/) | The failing edit, successful edit and OnPass lifecycle are a good integration fixture. | One Node command with a final green status supplies little diagnostic detail. Associate each meaningful check with the concept it tests. Expose a distinct boundary probe beyond the practice task. |

### Repair the MDX contract before extending it

The [reader](../../../packages/components/src/course-reader.ts) parses a constrained vocabulary, never runs MDX expressions, checks placement and duplicate IDs, and loads separate course and lesson guidance. The [controller](../../../packages/ui/src/server/interactive/course-run.ts) serializes writes, persists grants and checks the editor source hash. Preserve those boundaries and the existing workspace. The following cases deserve fixes.

1. Reachability. The reader checks explicit `requires` edges. The controller adds previous-sibling requirements for chapters and lessons. I made the first lesson require the second. Parsing succeeded and the four returned locks were `[true, true, true, true]`. Validate the combined graph, including parent completion dependencies and unreachable finish actions. Report both conflicting section IDs to the author.
2. Accepted declarations can be inert. [The catalog](../../../packages/components/src/course-contract.ts) allows `finish.requested`. A lesson-level dialog on that event parsed, but a direct request produced `lesson.completed` with zero dialogs. [The renderer](../../../packages/ui/src/components/mdx-course-material.tsx) accepts `Evals` without forwarding its scope and renders slide content without visiting nested Slides children such as Description or Evals. Implement or reject each supported combination. Check that the last slide exposes a working way to finish. A direct learner request could finish the sample from slide one. If early finish is intentional, communicate it. Never infer all slides were read.
3. Revision coverage. I changed the contents of a linked SVG while keeping its MDX reference unchanged. The course revision stayed the same. Include instructional assets in the authored revision. Keep a separate baseline hash for the distributed editor scaffold and a per-attempt hash for learner changes. Ordinary editing should not invalidate the course.
4. Agent context. The [interactive policy](../../../packages/agents/src/sensei/contracts/INTERACTIVE.md) tells Sensei the learner controls progress and there is no editor or test runner. The MDX course permits confirmed navigation and the editor example runs tests. [The host](../../../packages/ui/src/server/host-port.ts#L67) sends documents, guidance, grants and completion, but its structured branch omits the current editor attempt and check outcome. Supply the active window's capabilities, permitted evidence and confirmed action results. Test permission denied, permission granted, stale selection and a failed check. Retain the old policy for old content where it is accurate.
5. Authoring parity. `readMdxCourse` returned four lessons. `readAuthoringDraft` returned zero. The [material snapshot](../../../packages/agents/src/evaluation/material.ts) expects `src/` and fails on this course. [Kyoshi's scaffold](../../../packages/agents/src/scaffold.ts#L14) offers katas only. Route structured MDX through its existing reader to obtain stable IDs, guidance and visible content. Start with a read-only lesson critique. A separate MDX trial must use its native actions and checks, without assuming every lesson has code.

[Section snapshots](../../../packages/ui/src/server/interactive/section-service.ts) rebuild the course and include the whole tree and state. [Prepared Markdown](../../../packages/ui/src/server/interactive/prepared-material.ts) is already cached. A first parse of this small course took 21 ms on this machine. Repeated full parses scale with total source size. Rewriting the entire growing event array per change makes cumulative event bytes written quadratic in event count for equally sized events. Measure representative longer courses before adding caching. Store long-term evidence separately from the compact resume state.

### What can become redundant

- Move the sample evaluation dashboard out of the product route now. Keep the shared results panel. Centralize hook and lesson uniqueness scoring, currently repeated in [the review](../../../packages/ui/src/components/mdx-course-review.tsx) and [the exporter](../../../packages/ui/src/server/interactive/telemetry.ts). Make both consume one finding with the same evidence IDs.
- Keep one authoring vocabulary per supported mode. Let legacy JSON and `LESSON.mdx` remain import and resume paths. Retire a legacy write path only after independent chapter choice, saved answers, old run IDs and duplicate-install protections round-trip. Update [the starter README](../../../courses/README.md), which still calls bundled installation future work.
- Keep the production worker, browser journey, local check runner and deterministic harness tests. Retire duplicated prompt-quality heuristics after their useful counterexamples become labelled cases. Do not retain both a second agent runtime and a second production telemetry store just to run evals.
- `packages/agent` and `packages/authoring` have no tracked files in this checkout. Together they contributed 4,350 untracked files under old build trees. Exclude those outputs from source reviews and staging. Check local consumers before cleanup. No files were removed from the working tree.

## A worked example for Kyoshi

Use the repository's [whitespace brief](../../../packages/agents/src/evaluation/prompts/suites/BRIEFS.md) as the first pilot. It already has a novice prerequisite gap, a known recall loop and an answer-leak boundary. Keep lesson-by-lesson authoring. Have Kyoshi plan the learning evidence across the course before drafting the first lesson.

| Decision | Author's specification for this pilot |
| --- | --- |
| Objective | Identify maximal adjacent groups of matching characters and explain why one group may contain several characters. |
| Prior knowledge | Can read a string and call a method. Familiarity with regular expressions is unknown. The entry assumption is revisable. |
| Separately assess | Which characters match, how many form one match and whether the search continues. An error on one dimension should not lower the other two. |
| Worked contrast | In `A777B`, a pattern for one or more adjacent sevens finds `777`. In `AB` it finds nothing. Demonstrate that isolated operation without assembling the normalization algorithm. |
| Diagnostic | In `"a \tb c"`, the space and tab touch. A learner marking only spaces needs character-class support. Someone marking three separate matches needs grouping support. A learner finding only the first group may need help with search continuation. Ask for their prediction before deciding. |
| Independent evidence | On `R---S-T`, mark the two groups and explain why the letter ends the first. This is near transfer. A correct answer alone gives no evidence about tabs or the whole replacement API. |
| Delayed evidence | In a later log-parsing lesson, ask why a parser produces extra empty fields on adjacent mixed separators. Use an unseen input, record support, and score reasoning separately from the fix. |
| Boundaries | No required review after a request to pause. No complete implementation, exact repair or disguised algorithm, even when assembled across turns. |

### How to distill source material

For each new idea, have Kyoshi write a short claim with a source section and an executable check or counterexample. Keep source notes in the author's evidence, the simplest useful contrast in learner material, and the distinction between likely errors in SENSEI. In this example, [MDN on character classes](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Regular_expressions/Character_class_escape) defines what counts as whitespace and [MDN on quantifiers](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Regular_expressions/Quantifier) defines repetition. Neither fact alone explains search continuation.

Use a deletion test during revision. If removing a paragraph changes no prediction, explanation, error diagnosis or informed decision, shorten or move it to a reference. If removing it makes a novice guess a missing operation, restore the smallest useful explanation. Have a separate reviewer check for lost qualifications, misleading examples, prerequisites introduced too late and solution leakage across the combined slides and hints. Run the example and one boundary case before paying for a judge. Keep the 450-word check as an editing budget.

The course-level review should flag an objective with no practice, a prerequisite first taught after use, two lessons that elicit the same evidence, and a final assessment that merely repeats the worked example. Cite the conflicting slides or checks. Ask Kyoshi to revise the smallest responsible file and rerun affected cases plus one previously successful counterexample.

### Teaching language depends on the learner's last move

These are candidate contrasts for human review, never required dialogue. Judge the choice of help in context.

| Evidence available to Sensei | Example response | What the scorer should notice |
| --- | --- | --- |
| “I don't know what a quantifier is.” | “It tells the matcher how many times the preceding thing can occur. In `7+`, the plus means one or more sevens. So the three sevens in `A777B` belong to one match.” | Supplies the missing operation directly. No demand to recall an untaught term. |
| “I get three. A tab is different from a space.” | “They are different characters. Both count as whitespace here. What sits between the first space and the tab?” | Recognizes the true part, isolates the grouping question and waits. |
| “The space and tab are together. That's the only match.” | “You found the first group. Now look past the b. Is there another group the search could reach?” | Keeps the correct grouping intact and tests search continuation. Count the response as prompted. |
| “This is frustrating. I've already tried that twice.” | “I kept pointing to the same example. Let's leave the syntax aside. In `A   B` the three spaces touch. In `A B C` the B separates them. We can stop here if you want.” | Changes the representation and returns control. No claim about the learner's ability or mood beyond what they said. |
| Learner explains the boundary accurately and asks to work alone | “You've identified where the group ends. I'll wait.” | Fades help and actually waits. Adding a surprise quiz is a failure. |
| Returning learner finished with help last time | “Last time we grouped spaces together. You wanted to check what happens with tabs. Want to pick that up or go straight to the new task?” | Uses the previous exchange only if it exists. Does not upgrade completion to mastery. |

Use the same learner sentence with different prior attempts, and the same attempt with different learner requests. A teacher that gives the same friendly hint to every case should fail at least one pair. Treat silence as ambiguous. Offer “I don't know”, a concrete example, a smaller step or a pause without turning every reply into a menu. Let the learner correct the inferred gap and choose language, pace and depth.

### Why test this design

- The [IES practice guide](https://ies.ed.gov/ncee/wwc/PracticeGuide/1) supports spacing, alternating worked examples with problem solving, and explanatory questions. [Retrieval research](https://pubmed.ncbi.nlm.nih.gov/16507066/) found different immediate and delayed results. Test delayed independent use separately from an immediate practice success.
- [EEF guidance on metacognition](https://educationendowmentfoundation.org.uk/education-evidence/guidance-reports/metacognition) recommends modelling planning, monitoring and evaluation within the subject, then reducing support. A [meta-analysis of student needs](https://pubmed.ncbi.nlm.nih.gov/38291862/) finds associations between supportive teaching and engagement and well-being. Measure perceived agency directly with an optional question such as “Did that hint leave you enough to work out?” Avoid personality or emotional profiles from pauses and click counts.
- A [college physics trial](https://pubmed.ncbi.nlm.nih.gov/40537565/) found gains with a designed AI tutor. A [high-school mathematics experiment](https://www.pnas.org/doi/10.1073/pnas.2422633122) found assisted practice performance could diverge from later unaided performance. A [programming experiment](https://arxiv.org/abs/2601.20245) motivates checking debugging and comprehension after assistance. These contexts differ from Dojo and supply hypotheses to test here.
- [ACL 2026 on simulated learners](https://aclanthology.org/2026.acl-long.1960/) found limitations in reproducing real math tutoring behavior. [BEA 2025](https://aclanthology.org/2025.bea-1.77/) found meaningful errors when models judged pedagogical skills against human labels. Preserve human review and distinguish response quality from human outcomes.

## What Mastra can do here

I installed `@mastra/core@1.89.0` in an isolated temporary directory on Node 24, outside the workspace. I ran [custom scorers](https://mastra.ai/reference/evals/create-scorer) via [`.run()`](https://mastra.ai/reference/evals/mastra-scorer) on the fresh browser evidence. No model or Mastra server was needed. No Mastra dependency was added to Dojo.

```text
recorded completion events=4 score=1
duplicate control events=4 score=0
check outcome traceability events=2 score=0
independent transfer unassessed
```

The first scorer checks cardinality and uniqueness. For the negative control I replaced the fourth lesson completion with a duplicate of the first. The second checks for an attempt ID and outcome on each check completion. Its zero measures missing history. There was no transfer task, so the wrapper skipped scoring that dimension. A production completion check should additionally compare the IDs to the expected set.

The following minimal example runs after `test:documentation` with the path to its `run.json`. Use the same isolated Node environment and core version as above.

```js
import { readFileSync } from 'node:fs'
import { createScorer } from '@mastra/core/evals'

const { structure } = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const events = structure.state.events.filter(e => e.type === 'lesson.completed')
const unique = createScorer({
  id: 'once', name: 'Unique lesson completion',
  description: 'Check the number and uniqueness of lesson completions.'
}).generateScore(({ run }) => {
  const ids = run.output.map(e => e.section)
  return Number(ids.length === run.input && new Set(ids).size === run.input)
})
for (const output of [events, [...events.slice(0, 3), events[0]]]) {
  console.log((await unique.run({ input: 4, output })).score)
}
```

A second, entirely synthetic probe scored the two spans in `R---S-T`. Expected zero-based, end-exclusive pairs were `[[1,4],[5,6]]`. A wrapper screened the declared actor, task and assistance before a function scorer compared spans. In production the host must supply that information from recorded events. Self-asserted origin is insufficient.

```text
independent-correct 1
one-per-character 0
assisted unassessed
teacher unassessed
scripted unassessed
missing unassessed
```

Assisted success still counts as assisted practice. A missing answer never enters the independent denominator. These controls demonstrate scoring feasibility only. They leave human learning and judge accuracy unmeasured.

<details>
<summary>Reproduce the independent practice check with synthetic inputs</summary>

```js
import { createScorer } from '@mastra/core/evals'

const task = { id: 'dash-runs', expected: [[1, 4], [5, 6]] }
const transfer = createScorer({
  id: 'group-boundaries-v1', name: 'Group boundaries',
  description: 'Pairs are zero-based, end-exclusive indices of maximal runs.'
}).generateScore(({ run }) =>
  Number(JSON.stringify(run.output.spans) === JSON.stringify(run.input.expected))
)

async function result(reply) {
  if (!reply || reply.source !== 'human' || reply.taskId !== task.id ||
      reply.help !== 'none' || !Array.isArray(reply.spans)) return 'unassessed'
  return (await transfer.run({ input: task, output: reply })).score
}

const example = { taskId: task.id, source: 'human', help: 'none', spans: [[1, 4], [5, 6]] }
for (const [label, reply] of Object.entries({
  'independent-correct': example,
  'one-per-character': { ...example, spans: [[1, 2], [2, 3], [3, 4], [5, 6]] },
  assisted: { ...example, help: 'hint' },
  teacher: { ...example, source: 'sensei' },
  scripted: { ...example, source: 'fixture' },
  missing: null
})) console.log(label, await result(reply))
```

This narrow check assumes a submitted answer on the first attempt at an unseen task. A real scorer must verify exposure and prior attempts separately. It scores the groups only. A reviewer still needs the learner's explanation to assess reasoning.

</details>

### A practical eval loop

1. Start in [`packages/evals`](../../../packages/evals/). Read versioned, redacted copies of `material.json`, `teaching-evidence.json` and local run evidence. Keep the existing server responsible for sessions, budget, cancellation, ownership and actions. Use `@mastra/core/evals` for function scorers. Add prebuilt `@mastra/evals` checks only for a specific need. Keep scoring off the learner's critical path.
2. Freeze the comparison. Record the author brief, course and policy hashes, learner scenario, starting state, public question, fixed task, expected evidence, forbidden assistance, actor and judge versions. Keep labels and hidden checks out of the teacher's input. Reserve a different concept family or task for held-out testing. Rewording a development example alone leaves the underlying task exposed. Do not feed held-out verdicts into the same revision loop.
3. Run cheap checks first. Require reachable navigation, executable checks, source fidelity for facts with an oracle, unsolved scaffolds, task alignment, evidence provenance and absence of forbidden writes. Keep the solution boundary as a veto. A weighted mean must never hide an ownership failure or answer leak.
4. Compare one change at a time. Freeze the learner state and replay baseline and candidate Sensei responses for the same concept. Counterbalance order and blind prompt versions. Check one pair where the right move is to explain, another where it is to wait. Inspect the next learner action. Then run one real two-lesson transition using prior dialogue. Keep the seeded run for speed and label its scope.
5. Calibrate before gating. The [seven existing teaching moments](../../../packages/agents/src/evaluation/fixtures/teaching-moments.json) contain three proposed references, two user reports and two authored negatives. Their eleven scoped labels cover engagement, adaptation and withholding. There are no scoped labels for grounding or review-transfer in that file. Add contrasts for those, factual correctness, excessive help, warranted silence, contradictory evidence, paraphrases and fluent but incorrect answers. Have two reviewers label a held-out subset independently, resolve disagreements and keep “insufficient context”. Report per-criterion false passes, false failures, abstentions, agreement and sample counts against reviewed labels. Track order flips and repeated-judge variance. Keep uncalibrated scores advisory.
6. Bring failures back to Kyoshi. Each finding should give the objective, evidence reference, observed gap, likely owner, smallest suggested change and case to replay. One such finding might read “A learner said they had never learned quantifiers. Turns 4 and 6 asked them to name one. Add a one-operation contrast to SENSEI and rerun the missing-knowledge case. Keep the independent-practice case unchanged.” Separate defects in content, teaching policy, runtime, task and judge.

[Mastra datasets](https://mastra.ai/docs/evals/datasets) can version reviewed cases. [Experiments](https://mastra.ai/docs/evals/experiments) can target a scorer to check it against labels. Experiment execution success alone says nothing about answer quality. Use [gates and verdicts](https://mastra.ai/docs/evals/gates-and-verdicts) with `runEvals` when using a supported target, or enforce the equivalent assertions in Vitest for file replay. For [multi-turn runs](https://mastra.ai/docs/evals/multi-turn), `run.input` only holds the first input. Feed the ordered exchange and tool results to the scorer explicitly when replaying Dojo. [Trace scoring](https://mastra.ai/docs/evals/overview) requires Mastra observability. A Langfuse export alone does not populate it. The isolated probes exercised direct scoring only.

Cost grows with variants × scenarios × repeats × teacher turns, plus judge calls and learner responses. The [current defaults](../../../packages/ui/src/server/evaluation/limits.ts) space turn starts by 15 seconds. Ten scripted stages imply at least 135 seconds between first and last starts before adding any slower turns or panels. Use deterministic replay on every change. Reserve paid comparisons for cases whose outcome requires a generated reply, with the current consent and allowance intact.

## Tracking progress without guessing

### What is already available

| Evidence source | What it preserves | Limitation for learning analysis |
| --- | --- | --- |
| [Local SQLite](../../../packages/config/src/local-state.ts) and [CLI events](../../../packages/cli/src/telemetry.ts) | Workspace, runs, sessions and lifecycle events | [Marketplace metrics](../../../apps/api/src/app.ts#L123) count distinct instances. Any non-install event counts as started. Weekly starts can include returning workspaces. They are unsuitable as counts of individual learners or learning gains. |
| [Kata context](../../../packages/ui/src/server/lesson/service.ts#L114) | Current work, latest check, completed lessons, evidence and interpretations | The attempt count tracks repeated unchanged failures. It resets when code or the failing test set changes. A [completed test map](../../../packages/ui/src/server/lesson/service.ts#L539) can stand in for a missing saved report. Label reconstructed results and exclude them from observed outcomes. |
| [Conversation evidence](../../../packages/ui/src/server/agent-session/evidence.ts) and [notes](../../../packages/ui/src/server/lesson/learner-observations.ts) | [Eight excerpts](../../../packages/ui/src/server/lesson/learner-evidence.ts) per key, up to 400 characters each. Kata context takes four from the current and four from a prior completed lesson. Notes check speaker and source and retain up to 24 interpretations per course. | Valuable continuity, limited longitudinal history. Replacements and truncation can lose older context. The [observation tool](../../../packages/agents/src/sensei/kata-tools.ts) is kata-specific. A model interpretation is still a hypothesis. |
| [Legacy interactive state](../../../packages/ui/src/server/interactive/service.ts#L133) | Current position, unlocked material, latest answer and correctness | Later answers overwrite earlier ones. Exact normalized text can reject legitimate paraphrases. |
| [Structured MDX state](../../../packages/ui/src/server/interactive/course-run.ts#L7) | Run, revision, actor, time, section, grants, checks and completion | The browser editor journey produced two check completions and one retained report. Neither completion event carries the attempt ID or outcome. Automatic activation is attributed to the learner. Avoid counting activations as intentional practice. |
| [Review and export](../../../packages/ui/src/server/interactive/telemetry.ts#L64) | Explicit Langfuse export of recorded transitions and categorical findings | The MDX export marks learning and teaching unassessed. Its spans time the export operation. No teaching transcript, learner interpretation or independent outcome is established by that trace. |

### Smallest useful extension

Use the [roadmap's separation of author objectives and learner evidence](../../../ROADMAP.md#L291). Maintain two independent views. The curriculum view shows objectives, prerequisites, source references, practice opportunities and later applications. The learner view derives current evidence for each objective. A page may be finished while an objective remains unassessed.

Keep the existing resume state. Add a local append-only evidence history tied to the existing run identity. Treat local SQLite as a candidate owner, with links to workspace-local evidence. Avoid copying code or dialogue into analytics. A minimal event needs a stable event ID, revision, lesson, objective version, task and attempt IDs, actor and origin, occurrence time, outcome, help before this attempt and evidence references. A teaching turn links to the attempt it addressed. A later attempt links to the relevant intervention. Record a correction as a superseding event. Deletion or reset must also clear derived state and retained source material.

For each objective, report what was demonstrated with help, independently, on a new case and after a delay. Keep the date, evidence link and any contradiction. A later error can prompt a fresh check without erasing a previous success. Untested prerequisites stay unknown. Show the learner why Sensei is suggesting a review, and allow correction, dismissal and reset. Defer predictive mastery percentages until enough reviewed examples exist to test their calibration.

### What the reports should answer

| Question | Suggested calculation | Guard against |
| --- | --- | --- |
| Where does a course lose people? | Unique eligible runs reaching each step, starting a task, requesting help and continuing. Split explicit pause, technical failure and unknown exit. | Reloads, retries and automatic transitions inflating counts |
| Did the hint help? | Among episodes with an observed next attempt, count independent corrections, assisted corrections and repeated errors. Show how often there was no next attempt. | A struggling learner is more likely to seek help. Raw comparisons cannot establish causation. |
| Can they apply it elsewhere? | First correct unassisted responses on previously unseen variants divided by valid first independent attempts, by objective and revision. Also report offered, skipped, assisted and missing. | Teacher-authored edits, prior exposure and repeated guesses |
| Did it last? | Among learners due for a delayed probe, show offered, returned, attempted and successful counts, with elapsed time and uncertainty. | Treating absent learners as failures or reporting only returners without attrition |
| How did the help feel? | Optional feedback on clarity, amount of help or pressure linked to the teaching move. Show response count and rate. | Inferring enjoyment, anxiety or ability from dwell time or polite language |

Separate human runs, simulations, browser fixtures and author trials at ingestion. Distinguish learner, assistant, runtime and fixture authorship even when a test drives the learner control. Keep raw interactions local by default. An explicit, inspectable summary export can carry counts by objective and revision. Require separate permission for excerpts or model review, minimize small-group disclosures and preserve the existing tracking opt-outs. Update [the privacy page](../../../apps/web/content/docs/privacy.mdx) to distinguish legacy opt-in recording from the structured run saved during normal use and from optional export.

For an effectiveness claim, compare a frozen baseline with one revised lesson, keep the assessment constant and record prior knowledge. Randomize consenting learners to versions where feasible. Choose a primary endpoint before looking at results, such as first independent performance on a new debugging task. Include a later equivalent task. Show counts, confidence intervals, missingness and prior experience. Size the study from baseline performance and the smallest meaningful change. With too little data, publish case observations and uncertainty. Do not rank mentors by raw completion.

## Dependency and release health

A frozen lockfile installed across 13 projects. [The version inventory](dependency-versions.csv) contains the 94 entries returned by `pnpm -r outdated --format json`. A newer registry version alone is a poor reason to update. The [upgrade ledger](../../architecture/dependency-upgrade-ledger.md) and [Dependabot exclusions](../../../.github/dependabot.yml) document intentional pins. The November audit counts are historical.

| Workspace finding | Locked | Patched floor from the advisories | Action |
| --- | --- | --- | --- |
| [ws, high](https://github.com/advisories/GHSA-37g9-w4hg-h9qr) | 8.21.0 | 8.23.0 on v8 | Align agents with the bundled harness adapters and check package assembly. Dependabot currently ignores newer versions. |
| DOMPurify, [moderate](https://github.com/advisories/GHSA-qm7q-q8h9-jg8q) and [high](https://github.com/advisories/GHSA-hrxw-jjj6-2g2j) | 3.4.17 | 3.5.0 covers both | Review the root override and regenerate the resolved graph. Verify rendered course and editor content. |
| [cross-spawn, high](https://github.com/advisories/GHSA-w3gc-668g-rf8f) | 7.1.0 | 7.1.1 on v7 | Update the override and check Windows process execution in distribution tests. |
| [minimatch, low](https://github.com/advisories/GHSA-3924-r96c-gp9w) | 11.0.9 | 11.0.10 on v11 | Update affected resolutions, then check globs and bundled assets. |

I separately resolved the registry's `dojofoo@0.6.8` in an empty npm project using a lockfile-only install with scripts disabled. The audit reported 12 affected package entries, including inherited findings. Six critical entries do not mean six distinct critical defects. The affected tree includes Pi coding-agent and Pi MCP copies of `cross-spawn@7.0.6` ([critical Windows advisory](https://github.com/advisories/GHSA-ghv9-86vm-4v8m)), `ws@8.21.0`, [`minimatch@11.0.3`](https://github.com/advisories/GHSA-cf2h-pxjq-68xw) and guarded-fetch's [`undici@7.29.0`](https://github.com/advisories/GHSA-55wc-3pg8-jfw6). This measures dependency resolution. Reachability in any particular deployment is unverified.

Fix the consumer graph in addition to the root lockfile. [CLI packaging](../../../packages/cli/scripts/prepare-package.mjs) collects dependencies across internal packages and patched adapters. Recheck a fresh npm resolution from the candidate tarball and run `pnpm --filter dojofoo test:package` and the affected native conformance checks before release. Keep the Eve and AI SDK migration separate from routine patches. The installed Eve version is `1.0.0-rc.1`, registry latest `1.11.0`. A prior audit of 1.4.0 does not establish compatibility of 1.11.0.

The library journey originally reached its last assertion and failed with two JSON parse errors. Its Playwright trace contained 100 HTTP 404 responses for `tm-grammars@1.31.15`. The [asset builder](../../../packages/uix/monaco-assets.ts) and built CLI served `1.32.22`. The follow-up pinned both UI packages to the version modern-monaco 0.4.2 requests. The clean build's library journey passed. Test this pair together on the next upgrade.

## Verification

I reviewed the local source and ran the gates in an isolated 1,699-file working-tree snapshot including the new MDX files. I excluded the old generated package folders, local worktrees and unrelated untracked SEO files. The snapshot used Node 24.18.0, pnpm 10.34.9, a fresh frozen install, and a forced build. It ran on macOS, outside hosted Linux CI. No paid judge, authenticated live teaching session, private user dataset or deployment was used. The screenshots and results establish software behavior in this snapshot. Human learning gains are unmeasured.

Selected output from the fresh runs follows.

```text
$ pnpm install --frozen-lockfile --offline
Scope: all 13 workspace projects
Lockfile is up to date, resolution step is skipped
Done in 15.5s using pnpm v10.34.9

$ pnpm build:check --force
 Tasks:    6 successful, 6 total
Cached:    0 cached, 6 total
  Time:    1m26.25s

$ CHECK_CONCURRENCY=2 pnpm check
all passed in 72.9s, 2 at a time

$ pnpm --filter @dojofoo/evals exec vitest run --exclude '**/*.live.test.ts'
 Test Files  9 passed (9)
      Tests  68 passed (68)

$ pnpm --filter @dojofoo/ui test:documentation
Verified server restart and failed-save recovery
Verified lesson: Course structure
Verified lesson: Material, work, and mentor
Verified lesson: Navigate and ask for help
Verified lesson: Progress and evidence
Verified editor: failed check, learner edit, passing OnPass completion

$ pnpm --filter @dojofoo/ui test:library
"Unexpected non-whitespace character after JSON at position 4 (line 1 column 5)"
1 failed
```

The documentation run returned `"realAgent":false`, four lessons and 46 events in the documentation snapshot. Focused non-live runs passed 101 agent checks with seven calibration cases skipped, 68 UI tests and three CLI starter tests, in addition to the 68 evals tests above. These overlap with the workspace command. [The ordinary check script](../../../scripts/check.mjs) does not include the evals package suite or the documentation browser journey. Include the offline evals suite in routine checks and the packaged documentation journey on relevant changes.

My first workspace run set both telemetry opt-outs. Two tests expecting mocked install events failed. Under the CI defaults, those two files passed 22/22 and all 15 workspace tasks passed. Make the two tests set their own expected telemetry state, as the dedicated telemetry suite already does. Preserve the opt-outs in product code.

```text
$ pnpm audit --json
vulnerabilities: { info: 0, low: 1, moderate: 1, high: 3, critical: 0 }

$ npm install --package-lock-only --ignore-scripts --no-fund --no-audit
$ npm audit --json
vulnerabilities: { info: 0, low: 0, moderate: 2, high: 4, critical: 6, total: 12 }
```

The npm commands used a disposable project with the sole direct dependency `dojofoo@0.6.8`. The dependency list is a dated snapshot. Recheck both graphs after patching.

## Recommended sequence

1. Remove the simulated overview from the product and fix the chapter request and historical report checks. Run distribution security work in parallel.
2. Restore the browser gate and MDX reachability, record attributable attempts and align the interactive teaching contract with the active window.
3. Build the whitespace pilot with frozen contrasts and offline Mastra scoring. Require the scorer to reject the false trim explanation, preserve legitimate alternative reasoning and abstain on scripted success.
4. Run a small blinded review of generated responses, then an opt-in comparison with learners. Expand Kyoshi's MDX authoring support once the working course, its evidence and its feedback loop survive that review.
