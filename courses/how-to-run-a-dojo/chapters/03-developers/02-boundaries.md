# Find the owner of the behavior

- `packages/components` owns the native lesson components and their shared hooks.
- `packages/ui` adapts them to the local workspace and persists course progress.
- `packages/config` reads course configuration and resolves workspace state.
- `packages/cli` installs courses and launches the local application.
- `courses/` contains editable course sources; the installed learner copy is separate.

For a slide failure, distinguish rendering, navigation and persistence. For an
agent failure, inspect its recorded request and result. An unavailable service is
different from incorrect material or an unsuccessful learner attempt.
