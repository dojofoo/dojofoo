# How to use dojofoo

Start with **Start here**, then choose the chapter for your role. You do not need
to finish the developer or author chapter to use a course. This guide requires no
agent connection: reading slides and saving progress work on their own. The
existing learning workspace keeps Sensei beside the slides.

Use the native Previous slide and Next slide buttons. The final slide summarizes
the chapter; **Finish chapter** saves your progress. Reaching that slide does not
finish it automatically. After a successful save you can choose another chapter.

The chapter files compose the shared `<Slides />` component. Slide text lives in
separate Markdown files; optional teaching guidance lives in `DOJO.md`. Completing
the guide records what you chose to finish, not a score for understanding it.

Product references: [Quickstart](https://dojo.foo/docs/quickstart),
[Developers](https://dojo.foo/developers), [Authoring](https://dojo.foo/authoring).

## Run the local trial

From the dojofoo checkout, run:

```sh
pnpm --filter @dojofoo/ui test:documentation
```

This installs an independent copy, starts the actual local UI, reads all twelve
slides with a browser, tests explicit completion, a failed save and retry, and
reloads the page. It writes course/eval screenshots, recorded events and browser
checks to the evidence directory printed by the command. The real mentor panel
is retained; its unavailable state is simulated during this browser trial so no
paid model is called. `DO_NOT_TRACK=1` is set for the trial.

To inspect your own reading session, open **Show evals**, select **Record a new
run**, and return to the slides. After navigating or finishing chapters, open the
eval view again. Select **Inspect evidence** to see a finding's recorded step and
material. The report states which criteria were unassessed. Starting another run
preserves the previous run's file in `.dojo/reviews/`.

## Optional Langfuse export

The eval view's **Export to Langfuse** action sends the recorded transitions and
criterion results using OpenTelemetry. Set `LANGFUSE_PUBLIC_KEY`,
`LANGFUSE_SECRET_KEY` and `LANGFUSE_BASE_URL` in the UI server's environment.
`DO_NOT_TRACK=1` (or `true`) prevents export even when credentials are configured;
`DOJO_TELEMETRY_DISABLED=1` and `LANGFUSE_TRACING_ENABLED=false` also disable it.
Local course progress and explicitly recorded reviews still work offline.

Only run/chapter/slide identifiers, the content revision, state transitions and
findings are exported. Source text, paths, credentials and raw failure messages
stay local. Exported span durations describe the export operation; recorded
learner timestamps remain separate metadata. Slide progression does not require
model calls; the mentor uses the application's existing agent connection.

A saved browser trial can also be exported explicitly:

```sh
node --env-file=/path/to/.env packages/ui/scripts/export-documentation-trial.mjs /path/to/evidence/trial.json
```
