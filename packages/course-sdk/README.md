# Course views

Put a browser module in `views/ExampleView.js` in your course. Use it as the activity in a lesson's `index.mdx`. Its name must start with an uppercase letter, contain only letters and digits, and end with `View`.

```mdx
<ExampleView />

<Description>Try showing a hint and coming back to this lesson.</Description>
```

The module runs in an isolated frame. Dojo supplies this import when it opens the lesson. You can use plain DOM elements alongside the shared controls.

```js
import { Button } from "@dojofoo/course-sdk/components"

export default function mount({ root, preferences, save }) {
  const hint = document.createElement("p")
  hint.textContent = "Start with a small example."
  hint.hidden = !preferences.lesson.showHint
  root.append(Button("Toggle hint", () => {
    hint.hidden = !hint.hidden
    save("lesson", { showHint: !hint.hidden })
  }), hint)
}
```

- `props` contains the text, numbers and booleans from the tag.
- `openSettings(tab)` opens the named course tab in the workspace drawer from a focused view. Use a label registered in `practice.settingsTabs` or `"Difficulty"` when modifiers are available.
- `save("lesson", values)` replaces this view's preferences in the current lesson. `save("course", values)` shares preferences across lessons using this view in the same run. Each record holds up to 4 KiB of scalar values. Keep raw learner input out of preferences.
- `setModifier(id, active)` requests a change to an available `practice.modifiers` switch from a user gesture in the focused view. The host restarts the challenge with the new `props.modifiers`. Use the same switch for keyboard shortcuts and the Difficulty tab.
- `ready(false)` hides the host's Finish button until `ready(true)`. The learner chooses when to finish. This is a presentation choice and supplies no assessment evidence.
- `keyboard(input, onActionChange)` opts into keyboard focus when the workspace has no focused text field or open dialog. The callback receives the available action label or `null`. After `ready(true)`, pressing Enter on the primary input or frame body requests the same action as the host button. Pass `{ spaceToAdvance: true }` in the third argument to also accept Space after readiness. Call `event.preventDefault()` on the input to handle a key locally. A keyboard-driven view can pass a third argument like `{ hideButton: true, focusPrompt: "Click to focus" }` to hide the extra action button and blur the activity with a refocus control. For views with their own refocus control, `{ dimOnBlur: true }` darkens the full activity background and leaves the view in charge of which controls stay sharp.
- Pass `{ balanceFigureWith: element }` to `keyboard` to match the space above the input to the gap between the input and the element below it. This applies to a top-aligned credit figure.
- For a centered column, pass `{ figureSlot: element }` to `keyboard`. Reserve an empty first child in the column for the top-aligned credit figure. The host tracks its position as the column resizes and limits the figure height to 32–72 px. This takes precedence over `balanceFigureWith`.
- `Button(label, onClick)` and `Select(label, choices, value, onChange)` return native controls. Use literal Tailwind utilities and shared variables such as `text-(--text)`, `text-(--muted)` and `bg-(--brand)`. The host updates the theme without restarting the view.

An optional `credit` in the course's root frontmatter displays a logo on course cards and an attribution link below the activity. Supply `name`, an HTTPS `url` and images from the course's `assets/` directory. A `logo` appears in both places. Alternatively supply a square `icon` for the card and a `figure` for the link.

To animate a figure, map up to 15 names to local images in `credit.frames` (for example `wave: assets/wave.png`). The view can call `setFigure("wave")` to show that image, `setFigure(null)` to hide it and `setFigure()` to restore the default. Unknown names also restore the default. Set `credit.placement` to `top` to center the link over the activity and reserve room for it in your view. These changes stay in the activity and do not record learner progress.

For a themed sprite, point `credit.figure` and each frame to an SVG symbol such as `assets/mascot.svg#idle`. Give each `<symbol>` a `viewBox` and use `fill="currentColor"` for parts that should follow the Dojo accent.

For layout or mode changes, add a second description alongside the default one, for example `<Description when="course.layout" is="Dvorak">Rest on U and H.</Description>`. The learner and Sensei see the first matching description, falling back to the unconditional one. The preference can be course-wide or lesson-specific.

## Optional practice

A view lesson can declare an ordered checklist in its frontmatter.

```yaml
challenges:
  guided: With a hint
  independent: Try a new example
```

The view receives `challenge` with its stable `id` and `title`. Call `ready(false)` when starting. On completion call `report({ accuracy: 96, hintUsed: false }, "96%")` before `ready(true)`. Choose up to 32 finite numbers or booleans with camelCase keys and a one-line summary up to 64 characters. Omit raw input. The host saves the latest summary per challenge, includes the last six attempts in Sensei's context and requires every challenge before first completion. These are self-reported practice results, separate from verified checks. Sensei can mark attempted challenges or completed lessons for review.

To send completed attempts to Sensei automatically and allow coaching controls, opt in for a view in the course root frontmatter.

```yaml
practice:
  view: ExampleView
  settings:
    lesson.showHint: [true, false]
```

Each report can start a model turn. The run queues outstanding reports until the session accepts them, grouping up to 12 when catching up. The learner can continue offline. Sensei can restart an exercise or set a listed preference to an allowed value. Either starts a fresh attempt and preserves results. Only expose settings that support a fresh start. Courses without this declaration send no automatic practice turns.

### Coaching on changes

When using observations, a view can request historical comparisons with the result of its latest report.

```js
report(metrics, summary, { context, since, compare: "transitions" }, baselines => {
  // One summary per observed skill, limited to 128 distinct skills.
})
```

Use the same context and epoch milliseconds as the observations. Set `since` to the start of the attempt. The host returns `skill`, `count`, `misses`, `overlaps` and `medianMs` for the preceding 16 observations of each skill in that category and context. Only successful observations contribute to the median. It is null without a successful observation. Set `records: true` in the evidence to also receive the fastest positive clean interval as `bestMs` across the full prior history. Keep the results usable without a callback on older hosts.

Set `notify: changes` under `practice` for activities that repeatedly measure a skill. The checklist still uses `report`. Only changes trigger automatic coaching in this mode. Call the view's `observe` function during practice, including before a retry. Each batch describes one context, such as a layout and level of help. Supply up to 16 observations with up to four distinct `group/skill` labels per observation. Use letters, digits, dots, underscores or hyphens for identifiers. Never send input text.

```js
observe({
  context: "guided",
  samples: [{
    atMs: Date.now(), elapsedMs: 260, miss: false, overlap: false,
    skills: ["transitions/A-B", "direction/up"],
  }],
})
```

By default the host keeps separate SQLite files for attempts and skills under `.dojo/course-runs`, scoped to the run and revision. The view has no database access. Local observations retain timestamps, durations, misses and whether actions overlapped. A signal includes summary counts and medians and may identify a previously attempted challenge that exercised the same skill. Queued signals survive reconnects. Completing a challenge does not create one.

These are coaching heuristics. For each skill and context, compare successive groups of eight. A shift of three misses triggers feedback. For speed the median of correct moves must change by at least 25% and 40 ms, with seven correct moves shifting at least half that distance. A speed gain also requires no increase in misses. On a first group only, compare against 16–24 other moves from the same category and context. Flag an unusually slow group at 60% and 100 ms above that median, or a miss rate at least 37.5 percentage points higher. No score gates advancement.

### Optional coaching and extra practice

With `notify: changes`, a course can set `practice.coaching` to compare a run against recent attempts. Set `metric` and `quality` to numeric result names, `minimum` to the required quality, `threshold` to the percentage change and `group` to an observed skill category. Include a numeric `cohort` in the metrics for comparable attempts. Pass `{ context, since, counts }` as the third argument to `report`, using the observation context, start time in epoch milliseconds and counts by target label. Individual movement changes stay local in this mode. The agent can tune or disable the watch. A qualifying change can be delivered at first lesson completion.

Set `practice.coaching.stalls: true` only when the group's elapsed times represent consecutive practice intervals. The host stores summaries for completed ordinary attempts in the local attempts database. This starts with new attempts. It compares up to 64 attempts in one context and excludes intervals over two seconds. Each comparison window needs at least two attempts and three observations of the skill. Together they must span 20 seconds of active group practice. The latest `practiceProfile.coverage` counts observations, distinct skills, active milliseconds and skills eligible for comparison in this attempt. A persistent miss rate or relative delay can trigger `practiceProfile.stall` after an attempt, including a retry. A five-minute quiet period and suppression of the same unresolved skill limit interruptions. Explicit gain-only and off settings suppress these notices. Courses that omit the option retain the existing watch.

Opt into `practice.coaching.encouragement: true` to recognise personal bests and sustained practice. Report `activeMs` in the metrics, excluding idle time. The fourth argument to `report` can receive `(baselines, personalBest)`. A record includes `previous` and `score` for the same challenge and cohort, both meeting the quality minimum. For manual retries, send `observe({ context, restart: { since, activeMs, misses } })` before clearing the view. A restart earns no credit. Five active minutes or repeated retries with errors can prompt a private notice. With stalls enabled, `lesson.practiceProfile.progress` also summarises gains and priorities across exercises in the same context.

Provide a root `practice.mdx` with one or more challenges, the declared practice view and a plain description. Sensei can offer observed skills for a single attempt, repeat practice or a target score. In a one-time set, learners may retry each challenge through the final result. Every challenge needs a saved result to finish. An optional `<On event="practice.finished">` may contain one plain `<Dialog title="Congratulations!" celebrate confirm="Yay!">`. The host waits for dismissal before retiring the set and restoring the original challenge. The celebration uses the course figure and card colors. Acceptance opens this template without changing authored progress. The view receives `skills` (comma-separated), `context`, `mode`, `target`, `minimum` and a `finished` result for locked practice. The course creates the exercise. The host checks reported scores, handles locking and restores the previous activity.

Enable `practice.authoring` to accept one or more plain-text challenges up to the number of slots in the template. The tool takes a list of `{ title, text, retry }` entries. The current view receives `practiceText` and `practiceRetry`. The index can supply an `alphabet` string and a `related` mapping from skill IDs to related skills. The host checks observed alternatives against the same-context peer window. The fallback view receives at most one qualifying skill in `related`.

For on-demand chat feedback, `practice.map` takes `asset`, `title` and `caption`. The local SVG sprite in `assets/` has a `base` symbol and one symbol per target name. The host colors measured regions from the local review and links only to attempted, unlocked challenges.

Set `practice.skill` to the name of a course-local `skills/<name>/SKILL.md` folder. Sensei receives the file in `lesson.practiceSkill` through `dojo_context`. Declare optional exercise names in `practice.patterns` and describe how to choose them in the skill file. The host checks the selected `pattern` against those names. The view receives that name and an optional `example` of up to 48 characters. Treat it as plain text and check that it fits the exercise. Keep the rendering and subject rules inside the course.

### Optional practice libraries and reviews

Set `optional: true` on a chapter to let learners choose any lesson in it independently. Explicit prerequisites still apply. The chapter contributes no required lessons to the course total. Use `save("challenge", values)` to retain up to 4 KiB of preferences for the current challenge. Read them from `preferences.challenge`.

A stable `practice.history` name lets an updated course keep local observations for the same learner run while starting the new revision without old scores, grants, preferences or offers. Change the name when skill meanings change. The first update adopts raw samples from the previous revision. The original databases stay on disk.

Use `practice.notify: review` for aggregate feedback instead of per-attempt notifications. Use it with coaching, stalls, encouragement and a course-owned `practice.index` JSON file. The index maps each context prefix before the first dot to `targets` and `drills`. Map target identifiers to group names and directed skill identifiers such as `A-B` to arrays of `[lessonId, challengeId, count]`. The host checks these references against the current course.

For courses with timed corrections, `practice.coaching.recovery: true` enables a separate timeline and a ranked summary. A coaching group named `pairs` can report a completed correction as `pairs.recovery/A-B` using the entire interval and a substitution as `pairs.variants/A-B.label` with a course-defined identifier. Reserve the dot for separating the skill and label. Keep the original miss in the main group. The optional correction group never increases primary practice time.

The `practice.find` action takes one to eight skills and returns dated comparison windows and matching current challenges. Indexed courses can offer up to eight skills with a plain example of up to 180 characters. Set `practice.choice` with `primary` and `alternate` labels and a declared alternate `pattern` to add a one-time alternative in chat. The view receives an `assignmentId` for reproducible variation. Only acceptance changes the current activity.

A lesson view accepts one self-contained JavaScript module up to 256 KiB. Only the SDK controls are supplied as an import. No dependency installation, backend or telemetry setup is needed.

### Optional course analysis

For an indexed course with coaching enabled, add `analysis: measurements.js` under `practice`. The file lives next to `index.mdx`. Define a function without imports or exports. A `.ts` file with erasable types also works. A course that omits this field keeps the built-in review.

```js
function analyze({ rows, summary, requested }) {
  if (requested) {
    return { bySkill: Object.fromEntries(requested.map(skill => [
      skill, { clean: rows.filter(row => row.skill === skill && !row.miss).length }
    ])) }
  }
  const comparable = summary.targets.filter(item => item.exercises >= 3)
  return { comparable: comparable.map(item => item.target), insights: { measured: comparable.length } }
}
```

The host passes JSON for one context. It includes `context`, the index’s `targets` and optional `analysis` data as `config`, the recent attempt count from the progress summary as `attempts`, aggregate `summary` and up to 4,096 newest observations in `rows`. Rows come from the coaching group within the 1–2,000 ms review window. They include `skill`, `lessonId`, `challengeId`, `atMs`, `ms`, `miss` and `overlap`. Treat each call as independent. There is no live view or database handle.

- On review, return optional JSON `insights` for `lesson.practiceReview.insights`. Use `comparable` for measured target IDs to color and `notes` for plain text by ID, up to 240 characters each.
- On `practice.find`, `requested` lists the skill IDs. Return `bySkill` keyed by those IDs. Each ordinary match receives its own `insights`.
- With `notify: review`, first lesson completion queues a private review. Only an explicit `notify: true` and a `priority` matching a measured target can request a notice. The host checks freshness, watch settings, cooldown and duplicate delivery. A chat lookup cannot send a notice. Analysis cannot grant progress, navigate, restart or send a message.

The host loads a revision-checked file of up to 64 KiB in a fresh local QuickJS context through Vercel Labs `run`. It provides no imports, host functions, network or filesystem API. The limits are 750 ms, 32 MiB of guest memory and 32 KiB of serialized output. A failed hook leaves stored observations and completion intact and contributes no advice. Changing the hook changes the course revision. Use a stable `practice.history` when observations keep the same meaning.
