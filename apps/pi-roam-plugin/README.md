# Dojo.foo Courses

Open **Dojo.foo Courses** on Roam Home. The paired logo returns to Home. Choose Explore courses → Touch typing → Install course → Continue. The first install needs network access and uses the CLI's source audit. The course menu on the dashboard checks for updates or removes the installation. These actions and progress are shared with the standalone Dojo app.

From a lesson, press Cmd+K and choose Inspect Sensei. Back to lesson returns to the same exercise. No manually created session is required. The dashboard's separate Inspect Dojo Tools command is for development with a private Global session named `Dojo Tools`.

- Chatbot shows the main conversation's direct tools and additional calls available through code mode. Expand a tool to inspect its description and JSON input schema.
- Context reads Pi's committed model context. It shows the effective system prompt, tool names, conversation text and tool calls. Images appear as placeholders. Configured section names can exist before the first prompt. Provider formatting can differ.
- Plugin window lists available providers, registered panes and your permissions in this session. A permission here does not grant a tool to the agent.

The inspector uses the session's `configure` permission. Opening it sends no prompts. Sensei has `dojo_context`, `ask_question` and `dojo_a2ui`. Kata lessons also expose `dojo_lesson_verify` and `dojo_lesson_complete`. Roam sends the direct tool descriptions and input schemas to the provider. Its [prompt sections](https://github.com/earendil-works/pi/blob/main/apps/roam/docs/harness.md#prompt-sections) refresh before each request. `dojo_roam` explains the selected lesson's tools. `dojo_kata` supplies the saved learner file and check state.

Sending a message saves dirty kata code first. A failed save keeps the message in the composer. Verification runs the selected lesson’s checks on the saved file. Completion requires a passing check and offers the learner a choice. Only choosing Move on opens the next lesson.

`dojo_a2ui` is also available in the private Dojo Tools session.
It displays a read-only [A2UI 1.0](https://a2ui.org/specification/v1.0-a2ui/) `createSurface` card in the transcript.
It accepts one complete tree of up to 40 Text, Row, Column, Card and Divider nodes with a root named `root`.
Text is literal. Actions, scripts, external resources, bindings and incremental updates are unsupported.

Dojo's AgentQuestion sends an explicit response to the current session through Roam's conversation feed. A `practice.map` request offers the course's own progress visualization. Measurements come from the Dojo server. The model cannot provide a URL or fabricate the measured values. The native `ComposerFooterView` supplies the pickers and usage controls. Courses places the pickers beside the
attachment button and the usage controls above the composer. Other apps use the built-in footer. The placement
depends on Roam's attachment button markup. The model icon uses the built-in models.dev marks with the signed-in
provider as fallback.

## Authoring

Choose **New course** or an existing draft. Each draft gets a private Kyoshi conversation with the model selected in Pi. Cmd+K → Inspect Kyoshi shows its prompt and tools. The plugin builds Kyoshi’s instructions from the shared authoring skills with a Roam-specific tool description.

- `dojo_draft` lists the selected draft’s files or reads a saved file by its listed path. The server derives the draft from the private session. Unsaved editor text is not part of this tool.
- `dojo_propose` suggests replacing one unique excerpt. Review in editor applies it to the unsaved buffer. Save writes the file through Dojo’s authoring API. An excerpt that has changed or an unsaved file blocks review.

Changing drafts changes conversations. Trial opens a separate learner tab in Roam with Sensei. The draft stays open. Use Refresh to pick up external changes. Hosted authoring refreshes on window focus, while standalone uses its filesystem watcher. Before saving, Roam rereads the file. If another editor changed it, copy your edits before reopening the draft to merge them. This check and the write are separate requests. Evaluations are unavailable in this build.

## Local setup

Use Node.js 26.15.1 or newer for Pi Roam 1.11 and the plugin checks. The standalone Dojo CLI supports Node.js 24 and newer.

This workspace package is `@dojofoo/roam-plugin`. Roam uses `dojo.foo` for the
plugin and `dojo.foo.app` for its Courses link. Run from the repository root with [Pi Roam](https://pi.dev/roam) running.

```sh
pnpm install --frozen-lockfile
pnpm --filter dojofoo... build
pnpm --filter @dojofoo/roam-plugin build
pnpm --filter @dojofoo/roam-plugin check
HOST=127.0.0.1 node packages/cli/dist/index.js ui --no-portless --port 4567 --background --no-open
pi-roam plugin install "$PWD/apps/pi-roam-plugin" --yes
```

Open Roam via 127.0.0.1 on the same machine. Sign in to a provider in Roam for chat.
Use the CLI from this checkout or a compatible build of `dojofoo` (0.8.0 or later). Check `/api/health` for `courseHost: 1`. The published 0.7.0 build lacks this flag.
Standalone Dojo and Roam share courses and progress when they connect to the same server.
If this server is already running, skip the UI launch command. Roam reads its address from
`$DOJOFOO_HOME/ui.lock` (default `~/.dojofoo`). Restart Roam after changing ports and reload the page to refresh frame permissions.
With no server, Start Dojo checks the absolute JS entry in `DOJO_CLI`, the installed Dojo runtime, `~/.local/bin/dojofoo` and then PATH. The error page checks for recovery every 2.5 seconds. The Home location picker does not affect the Dojo installation.
For edits, repeat the build and check, then run `pi-roam apply`. The workspace uses the published
1.11 SDK for development. The plugin also runs on the local 1.10 host.

## Host boundary

Roam mounts the shared Dojo React routes directly through `appView`, with TanStack memory history so Roam owns the address bar. There is no app iframe. The host supplies the paired logo, account, chat, assets and owner-authorized requests. Onboarding remains standalone. A course can use Dojo’s existing sandboxed activity frame for a downloaded exercise such as MonkeyTypeView. Its host document is isolated from Roam and the activity code is checked against the course digest.

The account button uses `useMe()` for the live name and initial. Profile shows the local library summary. Settings opens Pi’s own account dialog directly on Editor (`preferenceSection`). Choose a palette and syntax theme there. The UIX controls keep those choices in browser storage and preview code in Monaco. Dark mode follows Pi until you select a mode for Dojo. In the same dialog, Profile includes a photo editor (`profileRow`). The cropped picture and Dojo mode are per-person Roam preferences. The picture appears in Dojo. Pi’s own header still shows its initial. The stable person ID keys the chat binding. Library progress is shared with the standalone installation. Roam includes sender identity in provider messages. No analytics service is needed.

The owner opens a private Roam session for each interactive run or individual kata. The server stores its binding separately from the editable session title. Only the bound worker can request lesson context. The composer waits for the course prompt and tool inventory check. This guard covers the plugin chat. Roam's general Coding interface and third-party plugins are outside that boundary. The model receives teaching instructions and can call for the current exercise, notes and progress. Anything you type or attach also goes to the selected provider.

## Verification

After building both packages, run `pnpm --filter dojofoo test:smoke`. It starts the CLI in a temporary workspace, installs the bundled starters and loads this plugin in Pi Roam’s SDK server. Roam opens a chapter, standalone Dojo resumes it and opens the first lesson, and Roam reads that lesson back. No browser, test provider or credentials are involved.

The release check (`pnpm --filter dojofoo test:package`) runs the same smoke test against an isolated npm installation of the CLI tarball.

Run `pnpm --filter @dojofoo/roam-plugin test` for the card validator and `pnpm --filter @dojofoo/roam-plugin test:host` after building the CLI and plugin. The latter uses Playwright Chromium, temporary Dojo and Roam homes, a local test provider and a live course download. It exercises Touch typing, settings, recovery, video, kata and MDX checks, draft isolation and repeated trials. Set `ROAM_SHOTS` to an output directory for screenshots, `ROAM_BROWSER=chrome` for Chrome, or `ROAM_PLUGIN` to an absolute unpacked plugin folder to test a distributable.

## Package layout

Following [Aperture’s Roam workspace](https://github.com/aliou/pi-ts-aperture/tree/main/packages/roam),
the manifest and source facets live at the package root. `plugin.ts` declares the shared inventory
contract, `server.ts` manages course bindings and the local connection, `worker.ts` reads session state, `surface.ts` validates cards and `web.tsx` renders Courses.
The hosted entry bundles the shared routes, UIX components, fonts and Shiki themes into `dist/`.
Roam loads the facets as source and supplies React. The build moves legacy UIX style tags to external CSS, so the app does not need inline stylesheets. The build disables Base UI style injection, bundles motion eagerly and uses Monaco’s local worker fallback. The Roam build adapts the pinned modern-monaco renderer for strict style policies. Recheck Markdown, line numbers, code editing and theme changes when upgrading it.

The package is private. To inspect the distributable locally, run `pnpm pack` in this folder.
[Roam supports npm, Git and local folders](https://docs.earendil.com/pi/latest/roam).
The [community directory](https://github.com/exomoon0/pi-roam-directory#submit-a-plugin)
accepts pull requests once a public repository and working install command are available.

## Roam 1.10 references

The installed SDK includes `docs/writing-plugins.md`, `docs/apps.md` (appView), `docs/harness.md`
(SessionHarness), `docs/target-api.md` (CodeText, preferences and modal routes),
`plugins/onboarding/tour-chat.tsx` (embedding chat) and `plugins/debug/conversation-detail.ts` (context replay).

Home renders the first additional tile only (`plugins/home/home-parts.tsx`). Show me around occupies it.
Courses uses a React portal into Home's grid and reuses Coding's card styles. If Roam changes its markup,
the app still has its own address and entry in Switch app.
