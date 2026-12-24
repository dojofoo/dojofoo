# Touch typing progression review · 14 December 2026

The first curriculum change to test is shorter blocks in chapters 2 and 3. A learner can currently make 229 consecutive non-space presses assigned to one finger. Alternating the existing left and right lessons in groups of three or four reduces that maximum to 65, preserves every drill and keeps the order within each finger. This is a calculation of exposure. The effect on retention and willingness to continue needs a trial.

This review covers the [course](../README.md) at revision `5762d79ad9ff`. All schedule changes below are proposals. No learner data is included.

## What online programs already do

The [iTechGuides comparison](https://www.itechguides.com/best/typing-software/) distinguishes curriculum, weak-key work and classroom management. The [TypingPractice.ai comparison](https://typingpractice.ai/learn/free-typing-practice-sites-compared) and [Presspace comparison](https://presspace.org/compare/) distinguish speed tests from instruction. Both sell or promote trainers. Use these comparisons to find features, then verify the task each product describes. Their rankings cannot tell us which method causes better retention.

| Evidence from the program | What its published metric can miss | What to bring to Dojo |
| --- | --- | --- |
| [TypingClub handbook, pp. 11–19](https://login.typingclub.com/m/edclubdocs/media/pdf/typing-jungle-handbook.pdf#page=11) introduces keys without a score, then practices individual hands and opposite Shift. [One-handed tracks](https://www.typingclub.com/) are also offered. | A correct character by itself cannot identify which finger typed it. | Give the first exposure an unscored option. Support a declared hand map before giving technique-specific advice. |
| [Typing.com](https://www.typing.com/curriculum/keyboarding) places reviews at units 8 and 13, personalized work at 18, assessment at 19 and Shift at 20. [Problem Keys](https://support.typing.com/en/articles/13785089) can generate stories around missed keys. | A problem key can work well after most predecessors. A story may reuse the same cues. | Keep an unseen assessment separate from the story, and include a matched direction with the same destination. |
| [TypingStudy lesson 8](https://www.typingstudy.com/en-us_english-1/lesson/8) combines V and M, key drills, words, three blind exercises and text within the unit. | An immediate blind trial can still draw on the preceding text. | Try an early guide-off line, then a different line at the next visit. The first default guide-off challenge here is 923. |
| [keybr](https://github.com/aradzie/keybr.com#readme) starts with frequent letters, targets weak keys and adds letters at target speed. | Speed on a key can hide large directional differences and speed–accuracy tradeoffs. | Compare directions separately using equivalent contexts. Preserve free progression. |
| [TypingPractice.ai](https://typingpractice.ai/) compares pairs with the learner’s own timing and selects sentences. Its [17 lessons](https://typingpractice.ai/lessons) require 95% accuracy and a correct use of each new key. | One success and a high line average can coexist with repeated misses on the intended transition. | Require several independent opportunities before claiming a stable change. Check misses, timing and word context separately. |
| [RlyType](https://github.com/vinayaksodar/rlytype) describes singles, pairs, triples, selected words, mixed reinforcement and focused drills. | An apparent two-key problem may belong to one three-key context. | Contrast an ending after two different starts. Limit comparisons to contexts with enough observations. |
| The [Presspace comparison](https://presspace.org/compare/) describes Monkeytype’s customizable speed tests and TypeRacer’s competition. | An easier text or practiced order can raise a speed record without improving transfer. | Keep optional pace feedback. Compare matched text families for progress and keep records separate from assessment. |

These are limits of particular measures. A comparison page’s silence about a feature is insufficient evidence of absence. Pair targeting and generated stories already exist. The useful question is whether an intervention helps someone type unfamiliar material later.

## How to read the counts

Generate every challenge through the [keyboard view](../views/MonkeyTypeView.js) using the order in the MDX course reader. Count one target per prompt character. Assign the course's conventional zone using the physical layout, even when Shift is involved. Count the opposite Shift requirement separately. A held Shift can serve several characters. Space is the combined opportunity for left and right thumbs. Any allocation between them sums to the Space count. There is no observation of which thumb was used.

Use the first prompt for each slot, including duplicated text. Separately generate the first completed retry using the view's remix step. Count overlapping directed transitions inside non-space groups, starting fresh on each line. Cross-check every direction, lesson, challenge and multiplicity with [the course index](../sequences.json). Letter case and signs matter. Multiple views of a transition in a learner database must never be summed.

### QWERTY targets

L and R denote hands. Finger 5 is little, 4 ring, 3 middle and 2 index. A total of 5,228 central Space presses can represent any split between the two thumbs. The paw in a typing animation cannot establish the choice.

| Chapter | Slots | L5 | L4 | L3 | L2 | R2 | R3 | R4 | R5 | Space | Shift L / R |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Home row | 1–26 | 41 | 37 | 39 | 94 | 94 | 36 | 36 | 35 | 160 | 0 / 0 |
| Reach and return | 27–83 | 0 | 0 | 207 | 272 | 272 | 207 | 0 | 0 | 293 | 0 / 0 |
| Outer fingers | 84–135 | 214 | 214 | 0 | 16 | 16 | 0 | 214 | 214 | 280 | 0 / 0 |
| Lowercase | 136–247 | 229 | 220 | 332 | 440 | 487 | 152 | 192 | 41 | 635 | 0 / 0 |
| Combine fingers | 248–307 | 61 | 91 | 131 | 255 | 188 | 122 | 175 | 24 | 347 | 0 / 0 |
| Everyday | 308–501 | 396 | 217 | 913 | 817 | 625 | 276 | 379 | 230 | 995 | 213 / 200 |
| Numbers | 502–647 | 375 | 342 | 271 | 602 | 427 | 179 | 223 | 359 | 727 | 79 / 78 |
| Symbols | 648–790 | 141 | 395 | 335 | 371 | 569 | 118 | 529 | 467 | 682 | 221 / 86 |
| Tricky sequences | 791–922 | 308 | 321 | 577 | 666 | 433 | 273 | 258 | 37 | 672 | 0 / 0 |
| Without guide | 923–993 | 226 | 160 | 367 | 379 | 307 | 137 | 176 | 96 | 437 | 38 / 14 |
| Optional library | 994–1189 | 712 | 712 | 712 | 1424 | 1424 | 502 | 502 | 292 | 1428 | 0 / 0 |
| Main path | 1–993 | 1991 | 1997 | 3172 | 3912 | 3418 | 1500 | 2182 | 1503 | 5228 | 551 / 378 |

At a constant 40 WPM, 24,903 main characters take about 125 minutes of typing. At 20 WPM they take 249. The optional pair library adds 7,708 characters or about 39 minutes at 40 WPM. These are scale estimates without reading, corrections, feedback, pauses or retries. An individual WPM gain cannot be inferred from them.

### Which movements each chapter supplies

The first four movement counts partition within-group transitions. Same key includes repeated letters. Travel means two different physical keys assigned to one finger. Same hand excludes that travel and repeated keys. The row counts overlap these categories. A destination on the home row cannot establish that the hands returned to their resting posture.

| Chapter | Moves | Same key | Travel | Same hand | Change hands | Leave home | Into home | Changed on retry |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Home row | 226 | 20 | 28 | 5 | 173 | 0 | 0 | 25 / 26 |
| Reach and return | 608 | 52 | 548 | 0 | 8 | 244 | 270 | 57 / 57 |
| Outer fingers | 556 | 52 | 488 | 0 | 16 | 228 | 256 | 52 / 52 |
| Lowercase | 1346 | 66 | 56 | 549 | 675 | 382 | 325 | 87 / 112 |
| Combine fingers | 640 | 34 | 57 | 317 | 232 | 96 | 70 | 54 / 60 |
| Everyday | 2664 | 187 | 134 | 1048 | 1295 | 640 | 516 | 109 / 194 |
| Numbers | 1905 | 73 | 102 | 632 | 1098 | 291 | 334 | 79 / 146 |
| Symbols | 2100 | 104 | 129 | 978 | 889 | 464 | 325 | 59 / 143 |
| Tricky sequences | 2069 | 137 | 262 | 833 | 837 | 573 | 434 | 107 / 132 |
| Without guide | 1340 | 33 | 105 | 512 | 690 | 324 | 356 | 0 / 71 |
| Optional library | 4656 | 216 | 516 | 1644 | 2280 | 918 | 918 | 196 / 196 |
| Main path | 13454 | 758 | 1909 | 4874 | 5913 | 3242 | 2886 | 629 / 993 |

Chapters 2 and 3 devote 90.1% and 87.8% of transitions to single-finger travel. The next chapter drops to 4.2%. On QWERTY, the right little finger goes from 214 targets in chapter 3 to 41 in chapter 4. In chapter 8 it gets 467 targets alongside 221 left Shift requirements. Teach punctuated text as its own context. Avoid interpreting a drop on one of these changes as general regression.

Chapter 8 contains 30 exact repeat lines beyond the first occurrence of each distinct prompt. Only 59 of its 143 challenges change on the first retry. Some repetition isolates a sign deliberately. Change the surrounding path or amount on a later pass while keeping the separator fixed.

### Layouts have different workloads

| Main course | Characters | Moves | Same-finger travel | Hand changes | Guided directions rechecked without guide | With guide on only | Stronger check among common 100 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| QWERTY | 24903 | 13454 | 1909 | 5913 | 210 / 570 | 360 | 89 |
| Dvorak | 24934 | 13473 | 1738 | 7940 | 214 / 576 | 362 | 89 |
| QWERTZ | 25017 | 13760 | 1955 | 7189 | 212 / 577 | 365 | 78 |

The optional sweep gives six observations per direction over four slots for every ordered pair in the 26-letter a–z alphabet and all ten digits, including doubles. It cannot certify word use, German extended characters or Shift. QWERTY has 353 of the 676 lowercase a–z directions in the main course. Its 570 guided directions of all kinds and 239 independent directions share only 210. Of the 360 guided directions with no guide-off check, 140 are lowercase letter pairs.

## What transfer coverage means

All 100 frequent pairs have at least one default guide-off exposure on each layout. Apply a stricter, provisional authoring check to the [frequency table](../FREQUENCIES.csv).

1. Require six guided occurrences across at least three challenges and two different lowercase contexts.
2. Require two guide-off challenges and at least one new lowercase context. A context is a letters-only token with at least three distinct letters. For novelty exclude every token encountered in the guided first pass or first retry, ignoring capitalization and surrounding punctuation. This is a proxy. Some tokens are physical drill fragments.
3. Count coverage, then verify real first tries in separate guide conditions. Repetition and delay are different. Scheduled slots cannot prove that a day elapsed.

The 89 qualifying English pairs account for 70.6% of the English reference mass against 76.1% for the top 100. The 78 qualifying German pairs account for 69.8% against 80.5%. The English sample is book text and the German sample is subtitles. See the [frequency method and sources](../PROGRESSION.md#which-words-get-repeated).

The English guided material contains 9,849 lowercase letter-pair occurrences on QWERTY. Relative to the reference shares, `ri` gets just 0.21× as much exposure, `ch` and `di` each 0.27×, while `ll` gets 2.34×. These ratios are prompts to inspect the design. Frequency alone cannot diagnose overtraining. A hard uncommon movement may deserve extra attention.

### Candidate independent lines

Keep these hidden until the learner's first attempt. Add each as a separate slot after other material. Recalculate novelty against the learner's history if personalized drills have used any of the same words. In a simulation these fill all 11 English gaps on QWERTY and Dvorak, and all 22 German gaps. They bring the defined opportunity check to 100 out of 100, without making any claim of mastery. The lowercase is intentional.

| Language | New prompt | Gaps addressed |
| --- | --- | --- |
| English | a camel named harry hid a diamond under a magic lid | ha, ca, na, ma, di |
| English | a silly prince dropped a lime in a spotless cauldron | ul, im, li, ot, ly, pr |
| German | vier dicke biber holen ein irrsinniges kochbuch | ol, bi, si, di, uc, ir, oc, rs |
| German | im westen serviert eine wilde eule würfel mit soße | we, ür, fe, wi, so, il |
| German | ein nasses nilpferd jagt im januar die silbernen gabeln | ss, ag, rd, ja, ab |
| German | ihre neueste erfindung ist ein versalzener kabelsalat | eu, ve, ih |

Also check `ju` in a fresh word, `ug` after two different starts and numbers 3 and 7 in a new message. QWERTY provides 46 guided opportunities for `ju` and 31 for `uj`, then zero of either without help. There is no `ug` in the main path. The current guide-off material omits digits 3 and 7. A prompt such as `the jury found 37 mugs and a jug of juice` combines several demands, so reserve it for a later application after separate checks. Test rare reversals with constrained taps if no natural word exists.

## Scheduling experiment

### Shorten the uninterrupted blocks first

The main course has no opposite-hand interval within the index lessons from slots 36 through 63. Spaces do not change which non-space finger the next group uses. Each index receives 229 exclusive targets, then the middle, ring and little fingers each get 166. Keep each listed group intact and change hands between groups.

| Group | Proposed order using current slot numbers |
| --- | --- |
| Index | 36–39 → 50–53 → 40–42 → 54–56 → 43–46 → 57–60 → 47–49 → 61–63 |
| Middle | 64–67 → 74–77 → 68–70 → 78–80 → 71–73 → 81–83 |
| Ring | 84–87 → 94–97 → 88–90 → 98–100 → 91–93 → 101–103 |
| Little | 104–107 → 114–117 → 108–110 → 118–120 → 111–113 → 121–123 |

This schedule reduces peak consecutive non-space assignments by 71.6% on all three layouts, independent of typing speed. It requires changing the lesson boundaries or scheduling logic to respect unlocks. Until then keep the current order and use a familiar line or unlocked challenge. Each candidate should preserve the current position. Never mandate a break or send a chat message for every flag.

### Place an easy line only when it has a job

These are starting parameters to test. No published optimum is assumed.

1. Estimate each interval as `(n × personal clean median + 8 × family clean median) / (n + 8)`, using only earlier samples in the same layout and guide state. Families are repeated key, same-finger travel, same-hand different finger, hand change, entering Space and leaving Space. Use the family alone when the direction is unseen. Abstain if the family is missing. Compare clean intervals with the same movement family. Time on a line includes corrections and reading.
2. Sum intervals for a prompt. Call an interval covered with three prior clean observations. At a block boundary consider a familiar line if two of the last three challenges took over 1.30 times the estimate with at least 80% coverage, or the three lines accumulated at least three reported misses. Consider changing the working hand when one zone has more than 60% of the last three lines’ non-space targets. Any of these signals can also reflect novelty, interruption or intentional testing.
3. Prefer a scheduled change already in the course. Examples include 33 and 124 for hand changes, 276 for alternation and 583–595 for lowercase after prices. If inserting a line, use only introduced keys, at most 10% of targets on the concentrated zone, no added modifier, at least 80% coverage and an estimated interval at least 15% shorter. Allow at most one extra line in seven main challenges. Omit it if a suitable line is unavailable. Leave timed tests and held-out probes alone.
4. Return to the direction in a new order. For confirmed difficulties compare a physical reach, the reverse, then the same reach inside a word. Follow one harder item with a short readable phrase using well-established directions. Let Sensei invite the learner in chat with one measured observation if a difficulty persists across exercises. A declined offer ends that suggestion.
5. Equalize opportunities to measure each zone. Never assign equal workloads to every finger solely to balance a chart. Reserve optional probes for under-observed movement families. A high score suggests a test in a different context. It cannot establish that more practice is harmful.

### What should count as success

The [challenge point framework](https://pubmed.ncbi.nlm.nih.gov/15130871/) motivates adapting difficulty to the person and task. The [2024 transfer meta-analysis](https://pubmed.ncbi.nlm.nih.gov/39205981/) reports inconclusive results in applied settings for random versus blocked practice. Test the switch after several repetitions before considering a random order. [Yamaguchi and Logan](https://pubmed.ncbi.nlm.nih.gov/24933701/) found sequence context mattered for a changed mapping. [Feit, Weir and Oulasvirta](https://userinterfaces.aalto.fi/how-we-type/) documented multiple effective finger strategies. The [postal typing study](https://www.tandfonline.com/doi/abs/10.1080/00140137808931764) motivates testing across days. None of these studies validates the proposed numeric cutoffs.

First compare the original sequence with the proposed rotation at the same practice volume. In a separate experiment, hold the order fixed and randomize eligible boundaries between ordinary progression and an optional familiar line. A second control with a neutral line of equal length can separate familiarity from extra keystrokes. The reasoning follows [microrandomized decision points](https://pmc.ncbi.nlm.nih.gov/articles/PMC9755932/). Keep a five-minute exclusion period between decisions to avoid overlapping engagement windows.

- **Learning.** Preselect weak, typical and strong directions before assignment. Compare first-try success and clean time on matched unfamiliar words, without assistance at baseline and on the next visit, initially 24–72 hours later. Weight directions equally within each stratum. Track change in correct first tries per ten active practice minutes, counting inserted lines in the cost. Report clean median ratios separately. Faster movement with extra errors is a tradeoff to investigate.
- **Continuation.** Use the difference in probability of finishing two more main challenges within five minutes of assignment. Count all randomized opportunities, including skips. The extra line earns no credit. Also record active time, next-day return and optional perceived difficulty. Distinguish the end of the course, a known technical interruption and a voluntary stop. A pause is ambiguous.
- **Decision.** Define acceptable learning and timing margins before seeing outcomes. Keep an intervention only when it improves continuation while preserving delayed accuracy, timing and target coverage. Analyze repeated observations by learner, report uncertainty and retest completion, and examine missing-outcome sensitivity. For scale, using a two-sided 5% error rate and 80% power, 70% versus 78% continuation needs roughly 471 independent observations per arm by a normal approximation. Repeated measures require pilot estimates of correlation and attrition. This illustrative calculation provides no forecast of improvement.

## Additions to prioritize

1. **Separate practice, switching and retention.** Capture first exposure, guide transitions, within-line position and a content fingerprint independent of lesson ID. Hold out a pool of fresh probes. Prevent retries, agent wording and pace ghosts from priming those prompts. Keep tests available without making them mandatory.
2. **Measure confounders.** Distinguish entry after Space, same-finger travel, modifier side, correction cost, mixed-order cost and a third-key context. Compare matched populations. Count a missed overlapping press separately from a delayed clean interval. Look for an error across exercises before escalating.
3. **Record the decision.** A learner who continued after a prompt may have continued anyway. With consent, keep assignment, eligibility, exposure, skip and outcome separate from the durable movement history. Preserve the course-local boundary. Do not retain wrong characters or private text for this analysis.
4. **Cover overlooked skills.** Include optional one-handed and nonstandard mappings, natural paragraphs with unseen quantities, new filenames and paths, short messages and self-composed text. Separate transcription from composition. Keep keyboard layouts and language frequencies distinct.
5. **Validate generated material.** Count target and reverse occurrences in both the first prompt and retry. Reject accidental new keys, repeated story templates, impossible novelty claims and hidden increases in modifier load. Review readability and humor separately from those deterministic checks. A generated line passing this check only establishes suitability for a trial.
