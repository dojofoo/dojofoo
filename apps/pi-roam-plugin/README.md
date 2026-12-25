# Dojo.foo Courses

Learn a course with Sensei or write one with Kyoshi in [Pi Roam](https://pi.dev/roam).
Open the same course in standalone Dojo to pick up where you left off. Both apps use
the same local Dojo server for installed courses, drafts and progress.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand-dark.png" />
    <img src="docs/brand-light.png" alt="Pi Roam + Dojo.foo" width="144" />
  </picture>
</p>

## Install from npm

Use this route once both npm releases are available. For development or a preview
build, use the local checkout instructions below.

On the Pi Roam machine, start a compatible Dojo server in your learning folder.
Skip the first command if the same server is already running. Review the plugin
installation prompt as the Roam owner.

```sh
npx dojofoo@latest ui --no-portless --port 4567 --background --no-open
pi-roam plugin install npm:@dojofoo/roam-plugin
pi-roam plugin list
```

Check that `dojo.foo` is enabled. Sign in to your model provider in Roam for chat.

## Install from a local checkout

You need a running Pi Roam server, owner access, Node.js 26.15.1 or newer and pnpm.
Run these commands from the Dojo repository root on the Roam machine. Use the CLI from this checkout.
The `dojofoo@0.7.0` release lacks course host support.

```sh
pnpm install --frozen-lockfile
pnpm --filter dojofoo... build
pnpm --filter @dojofoo/roam-plugin build
pnpm --filter @dojofoo/roam-plugin check
```

Start Dojo unless a compatible server is already running.

```sh
HOST=127.0.0.1 node packages/cli/dist/index.js ui --no-portless --port 4567 --background --no-open
```

Install the plugin, review the prompt and check that `dojo.foo` is enabled.

```sh
pi-roam plugin install "$PWD/apps/pi-roam-plugin"
pi-roam plugin list
```

Keep the checkout in place. Roam loads the plugin from that folder. Open Roam
on the same machine using `127.0.0.1`. Sign in to a model provider in Roam to chat.

## Try your first lesson

1. On Roam Home, open **Dojo.foo Courses**. You can also find it in **Switch app**.
2. Choose **Explore courses** → **Touch typing** → **Install course**. The first
   download needs network access. Dojo checks the course source before installation.
3. Choose **Continue** and click the typing exercise to focus it. Complete a drill.
4. Open [standalone Dojo](http://127.0.0.1:4567) and select **Touch typing**.
   Your progress should already be there.

Use the course menu to check for updates or remove a course. Both actions affect
the shared installation. The paired Roam and Dojo logo returns to Roam Home.

Use **Dashboard** above the lesson to return to the library. Browser Back follows
Roam history. If you opened Courses from Roam Home, Back returns to Home and
Forward reopens the library. Select **Continue** to resume your course.

## Ask Sensei

Open a lesson and type in the chat on the right. Roam keeps a private conversation
for each interactive course run or individual kata. Press Cmd+K → **Inspect Sensei**
to see the current instructions, conversation and available tools. Opening the
inspector sends no prompt.

For a kata, edit a file and ask Sensei to check it. Sending saves your edits first.
If saving fails, the message stays in the composer. After a passing check, you
decide whether to **Move on**. A practice map uses measurements from Dojo.

## Create a course

Choose **New course** or open a draft. Kyoshi can read saved files in that draft
and propose changes. Choose **Review in editor** to apply a suggestion to the
unsaved buffer, then **Save** to write it. Each draft has its own conversation.
**Trial** opens a learner tab with Sensei and leaves the draft open.

If another editor changed a file, copy your edits before reopening it. Roam
checks for changes before saving, but the check and write are separate requests.
Use **Refresh** to pick up external changes. Hosted evaluations are unavailable.

## What the model can see

The selected provider receives your messages, attachments, sender identity,
instructions and tool results. Sensei can request the current exercise, notes
and progress. For katas, the saved learner file and check state are included.
Kyoshi is limited to the selected draft. These limits apply inside Dojo's chat.
Roam's Coding app and other plugins have their own permissions.

| Conversation | Tools |
| --- | --- |
| Sensei | `dojo_context`, `ask_question`, `dojo_a2ui` |
| Sensei in a kata | Also `dojo_lesson_verify` and `dojo_lesson_complete` |
| Kyoshi | `dojo_draft` and `dojo_propose` |

**Inspect Kyoshi** shows the draft context. The dashboard's **Inspect Dojo Tools**
opens a separate development session. The inspector shows Pi's committed context
with placeholders for images. Provider formatting can differ. The plugin window's
permissions are separate from the tools granted to the model.

## Settings

Open **Settings** from the bottom-left account menu. **Editor** previews the
palette and syntax theme in Monaco and saves them in the browser. Dojo follows
Pi's light or dark mode until you choose an override. **Profile** lets you crop
a photo for Dojo. Roam stores the photo and mode per person. Pi's own header
still shows the account initial.

## Troubleshooting

- **Start Dojo fails.** Run the startup command above. Check
  `curl http://127.0.0.1:4567/api/health` for `"courseHost":1`. If an older
  server is running, stop it before starting the compatible CLI.
- **Roam finds the wrong server.** Check `$DOJOFOO_HOME/ui.lock` (by default
  `~/.dojofoo/ui.lock`). The Home location picker does not select the installation.
  After changing ports, restart Roam and reload the page.
- **The CLI lives elsewhere.** Set `DOJO_CLI` to its absolute JavaScript entry
  before starting Roam. Otherwise Start Dojo checks the installed Dojo runtime,
  `~/.local/bin/dojofoo` and then PATH.

## Development

After editing, rebuild and check the plugin, then run `pi-roam apply`.
The workspace targets the Pi Roam 1.11 SDK. The plugin ID is `dojo.foo` and
the app ID is `dojo.foo.app`. See the [Pi Roam plugin documentation](https://docs.earendil.com/pi/latest/roam#plugins).

```sh
pnpm --filter @dojofoo/roam-plugin build
pnpm --filter @dojofoo/roam-plugin check
pi-roam apply
```

If `pi-roam plugin list` shows **needs install** after a manifest change, run
`pnpm install --frozen-lockfile` from the repository root, rebuild the plugin and
run `pi-roam restart`. This reconnects all clients on that Pi.

Run these checks from the repository root after building both packages.

| Command | Coverage |
| --- | --- |
| `pnpm --filter dojofoo test:smoke` | Installs bundled starters in a temporary workspace. Roam selects a chapter, standalone opens its first lesson and Roam reads it back and resumes the same Sensei session after restart. No browser or provider required. |
| `pnpm --filter dojofoo test:package` | Runs the same smoke test against an isolated npm installation of the CLI tarball. |
| `pnpm --filter @dojofoo/roam-plugin test` | Checks the card validator. |
| `pnpm --filter @dojofoo/roam-plugin test:host` | Exercises permissions and the browser UI with Playwright Chromium, a local test provider and a live course download. |

For browser tests, set `ROAM_SHOTS` to a screenshot directory or `ROAM_BROWSER=chrome`
to use installed Chrome. To test a distributable, run `pnpm pack` in this folder,
extract the archive and set `ROAM_PLUGIN` to the absolute path of the extracted
folder containing `plugin.json`.

<details>
<summary>Host integration and upgrade notes</summary>

Roam mounts the shared Dojo React routes through `appView` with in-memory navigation.
Roam owns the address bar, account and chat. Onboarding stays in standalone Dojo.
The app mounts directly. A downloaded course can use Dojo's sandboxed activity
frame for an exercise. Dojo checks activity code against the course digest.

- `plugin.ts` declares the contracts. `server.ts` binds a course to a private
  session by person and run, independently of its editable title. Only the bound
  worker can request lesson context. `worker.ts` reads session state.
- Pi refreshes [prompt sections](https://github.com/earendil-works/pi/blob/main/apps/roam/docs/harness.md#prompt-sections)
  before each request. `dojo_roam` describes tools and `dojo_kata` supplies saved code.
  The composer waits for the course prompt and tool inventory check.
- `surface.ts` validates read-only [A2UI 1.0](https://a2ui.org/specification/v1.0-a2ui/)
  cards. One `createSurface` tree can contain up to 40 Text, Row, Column, Card and
  Divider nodes rooted at `root`. Text is literal. Scripts, actions, bindings,
  external resources and incremental updates are unsupported.
- `web.tsx` renders Courses. Roam supplies React. The build bundles shared routes,
  UIX, fonts and Shiki themes in `dist/`. It extracts legacy inline styles, disables
  Base UI style injection and adapts modern-monaco to Roam's style policy.
- Recheck the Home tile, composer controls and menus after Roam upgrades. Their
  placement depends on host markup. After Monaco upgrades, check Markdown, line
  numbers, editing and theme changes.

</details>
