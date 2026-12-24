# MDX course windows, actions, and a working documentation course

Status: native-layout and progression corrections implemented and behavior-verified; visual review remains with the user. Earlier runtime acceptance did not establish visual acceptance.

## Native layout and progression correction

- Reused the learner sidebar composition: CourseCard, Chapters, then the active
  chapter's Lessons. Removed standalone course/chapter introduction entries; chapter Markdown is
  included in the Sensei context.
- Restored the native description pane and its padding. Description supports
  Markdown and uses the owning lesson title. Slide content has default padding.
- Finish commits lesson completion and onward selection together, continuing
  through lessons and chapter boundaries and remaining at the course end.
  A stale request for the previous lesson cannot finish its successor.
- Fresh verification: 20 behavior tests passed across three files; UI typecheck
  and production CLI/UI build passed. The browser journey completed all four
  lessons and the kata, including progression, reload, failed-save recovery,
  stale requests, and local evals (67 recorded events).
  Logs: `/tmp/dojofoo-progression-tests.log`, `/tmp/dojofoo-layout-types.log`,
  `/tmp/dojofoo-layout-build.log`, `/tmp/dojofoo-layout-browser.log`.
- Screenshot: `/tmp/dojofoo-corrected-workspace.png`.
  Preview: `http://localhost:4581/learn/d6856395-7176-4243-8927-72a2e01a9db6`.

## Implementation evidence

- `courses/how-to-use-dojofoo` is the bundled documentation starter: two topic
  chapters, four lessons, twelve slides, separate DOJO/SENSEI guidance, and
  course/chapter/lesson `index.mdx` entrypoints. The existing native mentor
  workspace renders Slides/Editor, Description, Navigation and slide outlets.
- Persistent activation hooks, validated learner/agent actions, parent
  completion, lifecycle dialogs, check attempts, and export states implement
  the explicit transitions below. Hook identity and grants survive reload and
  server restart. Failed writes leave completion unchanged and allow retry.
- Browser evidence: `/var/folders/1y/bt_xnlvx77l48my801cxx01m0000gn/T/dojofoo-mdx-course-p0hJKT`.
  Four lessons, 51 recorded events, restart/failure recovery, local eval
  inspection, DO_NOT_TRACK export suppression, and the isolated editor's
  failure/edit/pass/OnPass flow passed. Inference is disabled in this trial.
- Actual Codex acceptance: `/var/folders/1y/bt_xnlvx77l48my801cxx01m0000gn/T/dojofoo-mdx-course-nio23i`.
  Codex advanced a slide and finished the first lesson through its registered
  tool. Both transitions are recorded with actor `agent`; 14 events were saved.
- [Remote run review](https://cloud.langfuse.com/project/cmxc2zbgp02qxad0j9zwlien7/traces/58ca0264cfb25e5e4c6d0db653f6b7a0)
  was read back through the official Langfuse CLI: one evaluator root and 14
  child observations, correct run/session identity, revision and confirmed
  agent action metadata. Hook/lesson uniqueness scores pass; teaching and
  learning quality is explicitly unassessed. Input/output initially lagged
  observation creation, then appeared on readback. Export timing describes
  the export operation; original action timestamps remain in metadata.
- Fresh preview: `http://localhost:4581/learn/a38ad164-1cf3-452a-9e29-23a31ae6de78`.
  Browser probe confirmed zero completed lessons; screenshot:
  `/tmp/dojofoo-fresh-course.png`. Preview uses DO_NOT_TRACK=1.
- Fresh Node 24.22.1 gates: frozen-lockfile install passed; forced build had
  `6 successful, 6 total` with zero cache hits; all 15 `pnpm check` tasks passed
  in 80.0 seconds. Logs: `/tmp/dojofoo-mdx-install-node24.log`,
  `/tmp/dojofoo-mdx-build-node24.log`, `/tmp/dojofoo-mdx-check-node24.log`.
  The packed CLI smoke also passed both bundled starter installations and
  returned HTTP 200: `/tmp/dojofoo-mdx-package.log`.
- The broader `local-library.spec.ts` journey now renders the real course
  rather than the chat fixture's empty Markdown mock. Its course navigation,
  reload and completion assertions passed. The later existing authoring-editor
  section fails the final no-browser-errors assertion: Monaco requests
  `/tm-grammars@1.31.15/grammars/...`, while the unchanged asset plugin ships
  version 1.32.22. The 404 bodies produce JSON parse errors. This test is not
  reported as passing; log: `/tmp/dojofoo-mdx-library-final.log`. A separate
  Monaco asset-version fix remains outside this course implementation.
- The in-app browser bridge was unavailable; the repository's existing
  Playwright setup supplied browser verification and screenshots.

## Goal

Deliver a ready-to-test **How to use dojofoo** course that demonstrates the agreed
course/chapter/lesson hierarchy in the existing learning workspace. Each section
has one `index.mdx` for learner content and composition. Native windows render
slides or an editor, with local navigation and authored action hooks. A real
Sensei can invoke permitted actions through the same validated controller as the
learner. Record a fresh run and make its behavior and evaluation evidence
inspectable. Validate the pattern on this course before extracting a general
authoring library or teaching Kyoshi to generate it.

This supersedes the flattened four-chapter design in [0311](0311-documentation-course-evals.md).
Audience labels do not determine the curriculum. Slides are material within a
lesson; chapters group lessons covering a coherent topic.

## Source structure

```text
course/
  dojo.yaml                         course/package metadata; legacy adapter retained
  README.md                         repository introduction
  index.mdx                         course introduction and composition
  DOJO.md                           course-wide agent teaching context
  chapters/
    understanding-dojofoo/
      index.mdx                     chapter introduction and composition
      lessons/
        workspace/
          index.mdx                 lesson introduction and window composition
          SENSEI.md                 lesson-specific agent guidance
          slides/
            01-orientation.mdx
            02-worked-example.mdx
            03-summary.mdx
        another-focused-lesson/
          index.mdx
          SENSEI.md
          slides/...
    another-coherent-topic/
      index.mdx
      lessons/...
  assets/
```

Discover membership from folders and entrypoints, using the existing Fumadocs
integration where it fits. Do not duplicate the discovered hierarchy in JSX or
require `<Chapters>` / `<Lessons>` components. Section metadata supplies stable
IDs independent of paths and an explicit ordering override; define and validate
one deterministic ordering convention before implementing the loader. Do not
introduce competing ordering files. Keep existing manifest formats readable.

`index.mdx` replaces the INTRO/LESSON split in this new format, not by deleting
existing course content. A slide can be a file or a directory with `index.mdx`
when it needs colocated resources. `DOJO.md` and `SENSEI.md` remain separate
teaching instructions. A mentor is always present in the established frame.

## Window composition

The lesson entrypoint composes the material window and surrounding content:

```mdx
<Slides>
  <Navigation />
</Slides>

<Description>
  Learn to locate the material, your work, and the mentor conversation.
</Description>

<On event="lesson.completed">
  <Dialog title="Lesson complete">Continue when you are ready.</Dialog>
</On>
```

`Slides` discovers adjacent `slides/`. `Navigation` renders only within its
enclosing activity window and uses that activity's capabilities. Description is
a sibling after the window in this example. Named regions fill existing native
UI; none of these components introduces another application frame.

A slide can override that window's navigation:

```mdx
# You have reached the end

<Outlet.Navigation
  prev={<Button.Prev />}
  next={<Button.Finish />}
/>

<Hook id="allow-lesson-finish" action="agent.allow.lesson.finish" />
```

The hook is a sibling, **outside** the outlet. The outlet supplies navigation
content; it does not own the hook. Its override applies to the active slide;
leaving restores the default navigation. The JSX-valued props accept registered
component compositions and fragments, not arbitrary event-handler code.

An Editor window uses the same Navigation contract. A bounded kata acceptance
example composes Editor, Tests, and OnPass -> lesson.finish using existing local
checks. Do not force a coding exercise into the documentation curriculum merely
to exercise this mechanism. Description and an optional read-only Evals view
can compose with either activity; mounting Evals never starts a model run.

## Explicit lifecycle states

New runtime behavior must expose its state machines rather than spread them
across unrelated booleans. The initial editor and check implementations now use:

```mermaid
stateDiagram-v2
  [*] --> Loading
  Loading --> Editing: loaded
  Loading --> LoadFailed: load failed
  LoadFailed --> Loading: retry
  Editing --> Checking: check requested
  Checking --> Editing: check result
  Checking --> CheckFailed: save or request failed
  CheckFailed --> Checking: retry
  CheckFailed --> Editing: edit
```

The host check lifecycle is `not run -> running -> passed | failed`; a code edit
makes the previous attempt `stale`. Attempt IDs prevent a superseded result from
completing a lesson. Rendering and completion cannot treat `running` or `stale`
as a passing check. Hooks transition from `unseen` to persisted `applied`; failure
leaves them eligible for retry, and reload restores `applied` without replay.
Continue auditing newly added run, event, and agent behavior for implicit state.

Navigation and completion are independent state dimensions: selecting or
activating a section changes `current`; only a validated finish action adds a
section to `completed`. Completion is terminal within a run. Reopening material
changes selection without erasing or replaying completion. Chapter and course
completion derive from their children's confirmed completion, rather than a
second set of independently mutable flags.

A newly confirmed lesson completion also selects the next lesson's first slide.
Finishing a chapter's final lesson selects the next chapter's first lesson;
finishing the course stays at its end. Selection is persisted in the same atomic
write as completion. Stale requests carry their originating lesson identity and
cannot finish the newly selected lesson. Hooks run only after that next section
is rendered. The sidebar uses the existing course card, Chapters list and the
selected chapter's Lessons list. Chapter introductions remain source/agent
context rather than extra navigation entries. Description is Markdown in the
native padded details pane, titled with its owning lesson.

Agent permission is `not granted -> granted` within the owning lesson and run;
the standalone hook causes that transition, while an agent request still passes
through current-lesson and evidence checks. No request can promote itself to a
grant. A failed atomic write commits neither the grant nor its hook marker.

Export uses explicit `idle -> pending -> exported | disabled | failed` UI states.
Retry leaves `failed` through `pending`. The host stores a fingerprint only after
export succeeds and rejects a changed run; an unchanged run reuses its saved
export. Notifications are pending until acknowledged and do not replay when a
completed section is revisited.

## Hook execution contract

The user's intended semantics are an action executed on the owning section's
first real learning render, with the result cached durably. Hooks are not just
active-slide visibility predicates and are not restricted to event callbacks.

- Start a declared standalone hook when its owning lesson or slide is first
  rendered in a learning run. Authoring previews, indexing, and compilation do
  not execute it.
- Identify executions by run, pinned content revision, stable section ID, and
  hook ID. Explicit IDs make resume behavior independent of source position.
- Persist successful execution and its result. Reloading, navigating away and
  back, restarting the server, or reconnecting must not execute it again.
- Restore a successful permission grant from persisted run state. Merely
  leaving its declaring slide does not revoke it. Scope it to the authored
  lesson/run; never carry it to another lesson or learner.
- A failed action is not cached as successful; expose failure and allow retry.
  Deduplicate concurrent requests. Use idempotent handlers for the crash window
  between action execution and recording its result; do not promise exactly-once
  arbitrary external effects.
- Pin the run's source revision. Content changes must not silently reuse an
  incompatible hook result or replay effects; define explicit restart/migration
  behavior before implementation.
- Execute through the controller after render activation, never as an
  uncontrolled React render side effect. Course/chapter bindings remain loaded
  while descendants are visited, independent of mounted introduction views.

## Actions and agent connection

Keep distinct concepts:

- `agent.allow.lesson.finish`: a cached hook grants Sensei permission to request
  completion of its owning lesson. It does not complete the lesson.
- A corresponding slide-scoped grant/action supports agent-controlled slide
  advancement without marking the lesson finished.
- `lesson.finish`: a command from native controls, an authored event, or an
  authorized agent. Validate authored requirements and persist before success.
- `lesson.completed`: a confirmed event used for subsequent authored behavior.

Use one typed component/action catalog for validation, rendering, and agent tool
descriptions. Describe props, slots, events, legal placement, argument schemas,
caller permissions, and result/error shapes. Compile declarative MDX to this
contract. Registered components can use React internally; course files do not
need arbitrary imports, callbacks, network code, or direct progress writes.

Expose current scope, state, and available operations to Sensei through the
existing agent connection. A grant must be authoritative persisted state, not
an agent's claim. Sensei cannot grant itself access or claim a test passed.
UI and agent requests reach the same action handler and return confirmed state
or a meaningful error. Chapter/course completion depends on authored required
children, not a navigation control being mounted.

Record action caller, scope, hook/event identity, arguments, result/error,
content revision, and supporting evidence. Reuse local run inspection and the
configured telemetry path. Preserve DO_NOT_TRACK and existing export consent;
local progress and inspection must work without export.

## Course and delivery order

1. Define the small catalog, discovery/ordering contract, cached hook lifecycle,
   and agent action schemas against the existing runtime. No new framework is
   assumed necessary.
2. Outline the documentation course with coherent chapter outcomes and multiple
   focused lessons, grounded in existing documentation. Establish prerequisites
   and lesson boundaries before writing decks. It should teach the learning
   workspace and the course workflow through explanations and worked examples.
3. Implement the loader/controller path and the smallest native component set
   needed by that course; retain the mentor, existing material frame, and design.
4. Author and run the documentation course. Use a fresh learner run, leaving a
   separate fresh preview rather than displaying all-completed trial state.
5. Verify an isolated kata example uses the same composition/action contract.
6. Inspect actual action and agent evidence in the existing eval view; document
   limitations. Extract reusable author/Kyoshi tooling only in a later slice.

No audience-based flattening, bespoke learning page, new visual language,
mandatory interactive assessment, or broad framework migration belongs here.
New styling uses Tailwind and the shared theme. Legacy migration remains [0114](0114-tailwind-only.md).

## Gate and acceptance evidence

Run from a fresh Node 24, frozen-lockfile installation with fresh temporary
learner state. Current repository gate commands:

```sh
pnpm install --frozen-lockfile
pnpm build:check
CHECK_CONCURRENCY=2 pnpm check
pnpm --filter @dojofoo/ui test:documentation --built
```

Extend the existing documentation journey for the new contract, rather than
reporting the old twelve-slide journey as acceptance. Verify observed behavior:

- Course/chapter introductions lead to actual lessons; each lesson renders its
  own MDX in the native mentor workspace.
- Navigation remains within the activity window; slide overrides restore on
  exit; navigating slides does not complete lessons.
- Standalone hooks execute once and their grants/results survive page reload,
  server restart, duplicate activation, and agent reconnect.
- Agent requests fail before permission; a real connected agent successfully
  advances a slide and requests allowed lesson completion afterward. A scripted
  tool invocation alone is integration evidence, not proof of agent use.
- Grants do not authorize a different lesson or run; test-based completion uses
  runner evidence. Failed persistence cannot report completion or unlock a
  parent; retry succeeds without duplicate transitions.
- The kata example passes and fails checks through the existing execution path.
- Local eval inspection links confirmed transitions to source and evidence;
  unavailable learning/teaching evidence stays unassessed. An Evals component
  renders recorded results without initiating evaluation.
- DO_NOT_TRACK disables export while local progress, hooks, and inspection work.

Tests cover behavior and characterization only: no CSS classes, DOM nesting,
or geometry assertions. Capture screenshots for human review of course,
navigation, and eval views. Paste fresh command outputs and evidence locations
before marking this goal complete. No deployment or publication is required.

## Design references

- [MDX components](https://mdxjs.com/guides/injecting-components/) and
  [compiler extensions](https://mdxjs.com/plugins/).
- [Fumadocs page tree](https://www.fumadocs.dev/docs/headless/page-conventions).
- [json-render catalog](https://json-render.dev/docs/catalog) and
  [registry / events / actions](https://json-render.dev/docs/registry).
- [Sandpack activity context](https://sandpack.codesandbox.io/docs/advanced-usage/hooks).
- [Slidev navigation and lifecycle](https://sli.dev/guide/global-context).
- [CopilotKit agent-callable frontend tools](https://docs.copilotkit.ai/reference/hooks/useFrontendTool).

These are references for patterns, not approval to add all these dependencies.

## Follow-up: navigation, availability, and prepared content

- Chapter changes use the existing directional menu view transition for the
  lesson list; the course card and chapter list retain their identities.
- Curriculum labels use at most two lines. Numbers and progress indicators
  align with the first line; accessible labels retain the complete title.
- Chapter and lesson availability derives from confirmed predecessor completion
  and explicit prerequisites. The server rejects locked selections, including
  direct API requests. Completed material stays available for rereading.
- The course response carries prepared Markdown for its authored revision and
  workspace asset context. A bounded server cache has explicit preparing/ready
  states and evicts failed preparations for retry. Rendering those blocks does
  not make per-paragraph preview requests or show Preparing preview.
- `intro: true` on an index opts into an introduction; `intro: { title: "Before
  you begin" }` sets its menu label. Course and chapter introductions are the
  first, unnumbered item in the corresponding list. A lesson with an intro opens
  it before its activity. Index prose becomes introduction content while Slides,
  Editor and Description remain activity content. Continue enters the first
  lesson/activity without completing anything. The persisted view is explicitly
  introduction or activity, independent of completion and availability.
- This is opt-in. The documentation course keeps its current entries; the
  isolated editor acceptance fixture exercises all three introduction levels.

Verification for this follow-up: 37 focused behavior tests passed; all 15
repository checks passed in 66.5 seconds; production build and UI/UIX typechecks
passed. Browser acceptance completed four documentation lessons plus the
three-level opt-in intro/editor fixture, rejecting locked navigation and making
zero Markdown preview requests during the documentation journey. A recorded
chapter change shows the lesson list sliding out/in while the course card stays
in place. Local cold/warm course response samples were 139/62 ms; these are
observations, not latency guarantees. Preview screenshot:
`/tmp/dojofoo-navigation-locks.png`. Full logs:
`/tmp/dojofoo-nav-tests.log`, `/tmp/dojofoo-nav-check.log`,
`/tmp/dojofoo-nav-types.log`, `/tmp/dojofoo-nav-uix-types.log`,
`/tmp/dojofoo-nav-build.log`, `/tmp/dojofoo-nav-browser.log`.
