# Course views and the course SDK

Status: first local activity implemented. System-wide plugin installation is a later decision.

A learner opens an ordinary lesson. Dojo keeps the workspace, Description and Sensei. The course supplies the practice surface. A lesson without a custom view keeps its existing behavior.

## The boundary

Before adding something to Dojo, ask two questions.

1. Would another course use this?
2. Should every course be required to use it?

A reusable feature can still be optional. Keep subject-specific choices in the course until a second example shows what is worth sharing.

| Dojo owns | The typing course owns |
| --- | --- |
| Course, chapter and lesson navigation | Drill sequence and teaching guidance |
| An isolated place to render a view | Keyboard, prompts, mistakes and scoring |
| Optional course and lesson preferences | Layout across lessons, guide per lesson |
| Shared controls and live theme | Arrangement of controls and keys |
| The learner's Finish action and existing hooks | When to offer Finish |

The [typing course](../courses/touch-typing) is installed from its own folder. Its [first lesson](../courses/touch-typing/chapters/home/lessons/anchors/index.mdx) uses a local view alongside a built-in component.

```mdx
<MonkeyTypeView drill="anchors" guide={true} />

<Description>
  Find the raised keys by feel.
</Description>
```

[The reader](../packages/course-sdk/src/mdx/course-reader.ts) resolves a lesson tag ending in `View` from the course's `views/` directory. MDX remains declarative. The [host](../packages/ui/src/components/course-view.tsx) checks the source digest and runs the module in a sandboxed frame. No typing code is bundled in Dojo.

## Stable author imports

[Course SDK](../packages/course-sdk/README.md) is the author-facing boundary. A course imports controls from `@dojofoo/course-sdk/components`. Keeping that path independent of UI and UIX lets us consolidate those packages later. The same rule applies to any new host controls we expose.

The [existing controller](../packages/ui/src/server/interactive/course-run.ts) owns completion. Saved display preferences cannot substitute for Editor checks, alter prerequisites, grant agent tools or establish learning outcomes. Slides, Editor and legacy material keep working without an SDK import.

## Next decision

Prove reuse with a second subject before adding a system-wide plugin registry. Keep aliases local and access scoped to the current course even if two courses use the same installed plugin. Consider custom backends, analytics, rating and feedback separately when a course needs them.

The compatibility gate is the existing documentation and editor browser journey plus installing the separate typing folder after building the CLI. Verify a layout persists, a guide stays local to one lesson, a stale write fails and both chapters can finish.
