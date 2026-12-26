# Dojo.foo Courses

Learn with Sensei or write a course with Kyoshi in [Pi Roam](https://pi.dev/roam).
Courses, drafts and progress are shared with standalone Dojo on this machine.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand-dark.png" />
    <img src="docs/brand-light.png" alt="Pi Roam + Dojo.foo" width="144" />
  </picture>
</p>

## Install from npm

You need a running Pi Roam server, owner access and Dojo CLI 0.8.0 or later.

In your learning folder, start Dojo if needed, then review the plugin prompt.

```sh
npx dojofoo@latest ui --no-portless --port 4567 --background --no-open
pi-roam plugin install npm:@dojofoo/roam-plugin
pi-roam plugin list
```

If Roam reports `npm isn't available to this Pi`, run these commands from a new
folder you can keep. The system npm downloads the plugin and Roam loads that folder.

```sh
tar -xzf "$(npm pack @dojofoo/roam-plugin --silent)"
pi-roam plugin install "$PWD/package"
```

## Install from a local checkout

From the repository root with Node.js 26.15.1 or later and pnpm, build both packages.
Skip the server command if a compatible Dojo is already running.

```sh
pnpm install --frozen-lockfile
pnpm --filter dojofoo... build
pnpm --filter @dojofoo/roam-plugin build
pnpm --filter @dojofoo/roam-plugin check
HOST=127.0.0.1 node packages/cli/dist/index.js ui --no-portless --port 4567 --background --no-open
pi-roam plugin install "$PWD/apps/pi-roam-plugin"
pi-roam plugin list
```

Keep the checkout in place. Roam loads `dojo.foo` from that folder.

## Start a lesson

1. Open Roam on `127.0.0.1` and choose **Courses** on Home or in **Switch app**.
2. Select **Explore courses** → **Touch typing** → **Install course** → **Continue**.
3. Click the exercise and type. Open [standalone Dojo](http://127.0.0.1:4567) to resume.

Back and Forward follow the screens you visit. Copy the address to reopen a lesson
or draft on this installation. The paired logos return to Roam Home.

## Chat and drafts

In **Coding**, expand **Courses**. A shared Sensei chat lives under the course.
Kata chats live in numbered lesson folders, grouped by chapter when the course defines
them. Choose **Open in Dojo.foo** in the chat toolbar or its **⋯** menu to return to the lesson. Draft chats
live under **Dojo Drafts**.

Opening Courses moves existing private Dojo chats from the top level when their
courses are available. Chats in other folders stay where you put them.

Sign in to a model provider in Roam. Use **Cmd+K** → **Inspect Sensei** or
**Inspect Kyoshi** to see the conversation, instructions and tools without sending a message.

| Chat | Access | Tools |
| --- | --- | --- |
| Sensei | Current exercise, notes and progress | `dojo_context`, `ask_question`, `dojo_a2ui` |
| Sensei in a kata | Also the saved file and check results | Adds `dojo_lesson_verify` and `dojo_lesson_complete` |
| Kyoshi | Saved files in the selected draft | `dojo_draft`, `dojo_propose` |

Your provider receives messages, attachments, sender identity, instructions and tool results.
Sending a kata message saves your edits first. If saving fails, the message stays in
the composer. You decide when to move on after a passing check.

Choose **New course** to start a draft. Use **Review in editor** to preview a proposal,
**Save** to write it and **Trial** to open a learner tab. Refresh after external edits.
The conflict check and write are separate. Hosted evaluations are unavailable.

## Settings and connection

- Open **Settings** from the account menu. **Editor** sets the palette and syntax theme.
  **Profile** sets your Dojo photo.
- If **Start Dojo** fails, check `curl http://127.0.0.1:4567/api/health` for `"courseHost":1`.
  Set `DOJO_CLI` to the absolute CLI JavaScript entry before starting Roam if needed.
- Dojo reads `$DOJOFOO_HOME/ui.lock` (default `~/.dojofoo/ui.lock`) independently of
  Roam’s location picker. Restart Roam after changing ports.

## Development

[Roam apps](https://github.com/earendil-works/pi/blob/main/apps/roam/docs/apps.md)
own their routes. `dojo.foo.app` mounts the shared React UI directly. An exercise
can use Dojo’s sandboxed activity frame. Roam supplies the session, composer and
[extension points](https://github.com/earendil-works/pi/blob/main/apps/roam/docs/ui-extension-points.md).
[Dojo](https://github.com/dojofoo/dojofoo/blob/main/docs/architecture/hosted-courses.md)
owns course requests, tool descriptions and scoped UIX styles. Roam binds private
sessions and renders native chat. Check Home, the pickers and Monaco after host updates.

Rebuild, run the plugin check and use `pi-roam apply`. If Roam reports **needs install**,
repeat the workspace install and build, then restart Roam. This reconnects all clients.

```sh
pnpm --filter dojofoo test:smoke
pnpm --filter dojofoo test:package
pnpm --filter @dojofoo/roam-plugin test
pnpm --filter @dojofoo/roam-plugin test:host
```

The host test uses Playwright Chromium, a local test provider and a live course download.
Set `ROAM_BROWSER=chrome` for installed Chrome, `ROAM_SHOTS` for screenshots or
`ROAM_PLUGIN` to the unpacked package directory to test a tarball.

For an upgrade test, set `ROAM_UPGRADE_FROM` to an unpacked previous release and run
`pnpm --filter dojofoo test:smoke`. It opens the old plugin, changes lessons in
standalone Dojo, then restarts Pi with the new plugin and checks the lesson and chat.
