# @dojofoo/course-sdk

Write lessons in MDX, check them locally and build custom activities for Dojo.foo.
The same course runs in standalone Dojo and Pi Roam.

## Write a lesson

Dojo supplies the native components. No imports or npm install are required in MDX.

```mdx
---
id: double
title: Double a number
---

<Editor file="./double.mjs">
  <Tests files={["./double.test.mjs"]}>
    <OnPass><Hook action="lesson.finish" /></OnPass>
  </Tests>
  <Navigation />
</Editor>

<Description>Return twice the input, then check your work.</Description>
```

Save this as a lesson’s `index.mdx` beside its two files. See the [course format](MDX.md)
for the directory structure, overviews, videos, slides and completion rules.

## Check a course

Install the SDK as a development dependency in your course repository.

```sh
npm install --save-dev @dojofoo/course-sdk
```

Run this as an ES module from the course root. The reader validates the MDX and
its referenced files without running lesson code or changing learner progress.

```js
import { readMdxCourse } from "@dojofoo/course-sdk/testing"

const course = readMdxCourse(".")
console.log(course.title, course.children.map(chapter => chapter.title))
```

For a local preview, run `npx dojofoo add /path/to/course --master` from a
separate learning workspace, then run `npx dojofoo`.

## Build a custom activity

Add `views/HintView.js` and use `<HintView />` as the lesson activity.
Dojo supplies the browser modules inside the isolated view.

```js
import { Button } from "@dojofoo/course-sdk/components"
import { usePreferences } from "@dojofoo/course-sdk/hooks"

/** @type {import("@dojofoo/course-sdk").CourseView} */
export default function mount(view) {
  const hints = usePreferences(view, "lesson")
  const hint = document.createElement("p")
  hint.textContent = "Start with a small example."
  hint.hidden = !hints.get("visible")
  view.root.append(Button("Toggle hint", () => {
    hint.hidden = !hint.hidden
    hints.update({ visible: !hint.hidden })
  }), hint)
}
```

| Entry point | Use |
| --- | --- |
| `@dojofoo/course-sdk` | Course definitions, `CourseView` and `ViewContext` types |
| `/schema` | `courseComponents` with allowed parents, properties and examples, plus `courseEvents` and `courseActions` |
| `/components` | Browser controls including `Button`, `Select`, `Keycap`, `Shortcut`, `Metric` and `Results` |
| `/hooks` | `usePreferences` and `onShortcut`, which returns a cleanup function |
| `/testing` | Node readers for indexed courses and legacy slide lessons |

See [course views](VIEWS.md) for focus, progress, keyboard input and practice results.
