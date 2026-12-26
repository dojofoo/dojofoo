# Native MDX courses

See the [documentation course](https://github.com/dojofoo/dojofoo/tree/main/courses/how-to-use-dojofoo)
and [editor example](https://github.com/dojofoo/dojofoo/tree/main/packages/ui/test/fixtures/mdx-kata)
for complete examples.

## Files and ownership

```text
course/
  dojo.yaml
  README.md
  index.mdx
  DOJO.md
  SENSEI.md
  chapters/topic/
    index.mdx
    SENSEI.md
    lessons/lesson/
      index.mdx
      SENSEI.md
      slides/01-introduction.mdx
      slides/02-example/index.mdx
```

The filesystem defines membership. Course, chapter, and lesson entrypoints use
frontmatter `id` and `title`; `order` optionally overrides filename ordering.
`requires` refers to stable section IDs. IDs are unique across the course.
A chapter can set `marker: "99"` to show a short label in the sidebar and
curriculum without consuming a chapter number. Use one to three letters or
digits. Set `optional: true` separately to let learners skip that chapter.
A chapter groups lessons; slides are material within a lesson. Root README is
repository documentation, while index.mdx is rendered learner content.

## Sensei guidance

Put rules that apply throughout the course in the root `DOJO.md`. Sensei loads
them when the conversation starts. Put optional notes for a particular page
beside its `index.mdx` in `SENSEI.md` or `SENSEI.mdx`. The MDX file takes
precedence if both exist.

| File location | When Sensei receives the notes |
| --- | --- |
| Course root | On the course introduction, for example to guide a first welcome |
| Chapter folder | On that chapter's introduction |
| Lesson folder | Throughout that lesson, including its introduction and slides |

Each turn includes the current navigation path in `location`, the section kind,
the view and the applicable notes in `sensei`. Course and chapter introduction
notes stay on their own pages. A sibling `practice.mdx` has no introduction.

`intro: true` enables a page. It does not start a conversation. A new interactive
session sends one opening turn for the current view. Continue and later visits
reuse the conversation. Use the files above for private guidance. There is no
`<Sensei>` tag or `sensei:` frontmatter setting in this format.

## Practice maps in chat

An indexed practice course can supply `practice.map` with an SVG `asset`, a
`title` and a `caption`. Define a `base` symbol and a symbol for each target
in the course index. Use the same view box throughout. The host renders these
symbols as selectable regions. Sensei calls `practice.map` with the current
`sectionId` and optionally a `chapterId` from `mapChapters`. The host measures
that chapter's exercises in the current practice context.

The course analysis hook receives `map: true` for a map request. It can return
`regions` keyed by target. Each region has a `relative` value of `above`, `below`,
`even` or `limited`, plus an optional `trend` and short `detail`. A trend selects
the SVG symbol named after the target with a `-up`, `-down` or `-steady` suffix.
The host computes counts and binds actions. A selection stays local until the
learner requests practice or revisits a challenge.

With `practice.notify: review`, an optional `practice.map.checkpoints` list of
chapter IDs enables a Sensei turn on first completion when at least two regions
are comparable. Quiet mode and cooldowns apply. Other courses keep their
existing notification behaviour.

## Practice settings and modifiers

A course can add up to three tabs to the workspace settings drawer. Each tab maps up to twelve keys from `practice.settings` to labels. The first allowed value is the default. A boolean pair renders a switch. Other choices use a select.

```yaml
practice:
  view: QuizView
  settings:
    course.pace: [steady, quick]
    lesson.examples: [true, false]
  settingsTabs:
    Quiz:
      course.pace: Pace
      lesson.examples: Show examples
  modifiers:
    timed:
      label: Timed
      note: Finish each round before the clock runs out.
    blind: Hide hints
```

Declaring up to eight modifiers adds **Difficulty → Modifiers** for the registered practice view. The view receives effective booleans in `props.modifiers` and owns their behaviour. Selections carry through lessons and assigned practice. Changes restart the current challenge and keep existing scores.

A chapter or lesson can set `modifierRules: { timed: true }`. A lesson can add `challengeModifiers: { warmup: { timed: disabled } }`. The most specific rule wins. A boolean sets the default until the learner makes a course-wide choice. The value `disabled` disables the switch and passes false for that scope, preserving the choice for later. Other defaults are false. Resetting Difficulty restores the applicable rules for available modifiers.

## Course overviews

Set `intro: true` on a course, chapter or lesson, then compose one overview in
its `index.mdx`. Start with the image, or add explicit `title` and `summary`
props for a heading above it. Use `<Course.Footer />` to keep Continue at the
bottom right while the overview scrolls. Without a footer, Continue follows the
text. Plain Markdown intros still work.

```mdx
<Course.Overview>
  <Course.Header src="assets/lake.webp" alt="Reeds along the edge of a lake" ratio="2:1" />

  <Course.Features>
    <Course.Feature title="Listen">Hear the call in isolation.</Course.Feature>
    <Course.Feature title="Compare">Pick out a similar song.</Course.Feature>
    <Course.Feature title="Identify">Recognise it in a dawn chorus.</Course.Feature>
  </Course.Features>

  <Course.Description>
    ## The first recording

    Listen for the **two short notes** before the long trill.

    <Course.Image src="assets/song.png" alt="Two notes followed by a trill" />
  </Course.Description>

  <Course.Curriculum />

  <Course.FAQ>
    <Course.Question title="Do I need headphones?">
      Any speaker that reproduces high notes will work.
    </Course.Question>
  </Course.FAQ>

  <Course.Link href="https://www.birds.cornell.edu/" title="Cornell Lab of Ornithology" note="Field resources" />
  <Course.Footer />
</Course.Overview>
```

Each block is optional. The feature list uses three columns when the material
pane is wide enough. The curriculum reads the current section's children or
challenges. Set `ratio` on `Course.Header` to two positive numbers separated
by a colon. For example, `5:2.5` and `2:1` give the same frame. The default is
5:2 for images and 16:9 for videos. For a video header, use this block.

```mdx
<Course.Header>
  <Course.Video src="assets/dawn.webm" title="Dawn chorus" />
</Course.Header>
```

Images and videos also work inside `Course.Description`. Give images alt text
and optionally a `caption`. Paths are relative to the MDX file and must stay
inside the course. Use PNG, JPEG, WebP or SVG for images and MP4 or WebM for
videos. Use `Course.Link` for an HTTP or HTTPS reference with a title and an
optional note. Use Markdown links for ordinary links in prose.

## Window composition

A lesson index composes the existing learning workspace's material area:

```mdx
<Slides>
  <Navigation />
</Slides>

<Description>Explain the lesson's goal here.</Description>

<Hook id="allow-navigation" action="agent.allow.slide.finish" />
```

Slides discovers adjacent `slides/` files. A slide can provide the native
navigation region's content:

```mdx
<Outlet.Navigation prev={<Button.Prev />} next={<Button.Finish />} />

<Hook id="allow-finish" action="agent.allow.lesson.finish" />
```

The outlet fills the existing navigation region while that slide is active.
The hook is a sibling, not outlet content. Successful hooks execute once per
section/hook ID in a revision-pinned run and restore from persisted state after
reload or restart. Agent grants remain scoped to that lesson and run. They make
an action available; they do not finish the lesson themselves.

The learner and agent use the same validated action handler. Slide advancement
and lesson completion are separate actions. Completion is confirmed only after
persistence. Rendering, compiling, or previewing source does not itself finish
anything. Only learning activation executes the standalone hooks.

## Events and checks

A chapter can react to its confirmed completion while a child lesson is open:

```mdx
<On event="chapter.completed">
  <Dialog title="Chapter complete">You can revisit these lessons.</Dialog>
</On>
```

Acknowledging a dialog persists its dismissal; reloading does not replay the
completion transition. The controller owns lifecycle handlers independently of
whether an introduction is mounted.

An editor lesson uses the same native workspace:

```mdx
<Editor file="./double.mjs">
  <Tests files={["./double.check.mjs"]}>
    <OnPass><Hook action="lesson.finish" /></OnPass>
  </Tests>
  <Navigation />
</Editor>

<Description>Implement double, then check your work.</Description>
```

The initial editor runner uses Node's built-in test runner and reports the
command as one aggregate check. It does not claim individual test counts.
Edits invalidate the previous check, and completion requires a passing result
for the current source hash. The editor and check lifecycles have explicit
states; superseded check results cannot complete a lesson.

## Inspection and compatibility

The native eval view displays confirmed run events, recorded checks, and their
source context. `<Evals />` can also include run inspection in authored content.
These records do not establish learning or teaching quality. External export
is explicit and respects DO_NOT_TRACK; local progress works independently.

The parser accepts registered component compositions and literal props. It
never evaluates course imports or arbitrary JavaScript. The host retains its
existing mentor, layout, controls, and design system.

Legacy JSON lessons and the earlier LESSON.mdx slide subset remain readable.
New courses should use the index.mdx structure above.
