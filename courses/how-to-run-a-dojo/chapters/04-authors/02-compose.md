# Compose with shared lesson components

This course's `dojo.yaml` points `lessons` to `chapters`. Each chapter has a
`LESSON.mdx` with its title, optional prerequisites, and a shared component:

```mdx
<Slides slides={["./01-intro.md", "./02-summary.md"]} />
```

The slide files contain the learner-facing text. The component owns navigation
and its finish button. The shared hook saves completion; the course does not need
a click handler, a progress script or an API request embedded in the MDX.

Keep optional Sensei guidance separate from the slides and evaluation criteria.
The current slide format accepts declarative file references, not executable
JavaScript expressions in component props.
