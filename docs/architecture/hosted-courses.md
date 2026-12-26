# Hosting Dojo courses

Mount `HostedCourses` from `@dojofoo/ui/hosted` inside
`HostedRoot` from `@dojofoo/uix/hosted`. Import `@dojofoo/ui/hosted.css`. Roam's entry is
[web/app.tsx](../../packages/pi-roam-plugin/web/app.tsx).

## Where changes belong

- [UIX](../../packages/uix/src/hosted) owns scoped styles, keyboard shortcuts,
  editor overlays and preferences. Separate roots have private preferences.
  To share a separately mounted settings panel, pass the same
  `createPreferences({ persist: true })` result to both. Persistence uses
  the existing device keys.
- [CourseHost](../../packages/ui/src/lib/course-host.ts) supplies the host's
  links, identity, mentor and transport. Each mount has a memory router and a
  query cache. The outer host owns the address and Back. Use `useCourses()`
  for page requests and pass the router's request function to loaders.
- [The course client](../../packages/ui/src/hosted/client.ts) limits owner
  requests by method and path. A worker gets only the material or check for
  its private binding. Keep binding keys stable across upgrades.
- [Hosted tools](../../packages/agents/src/hosted.ts) define mentor capabilities
  and guidance. Roam registers native tools and cards, authorizes the caller,
  binds sessions and verifies the configured agent before showing chat.

## Adding a host

Implement the [host interface](../../packages/ui/src/lib/course-host.ts).
Supply the host's own React and keep native styles in its integration.
Mark native controls with `data-dojo-native` to exclude their children from
Dojo's reset. Place out-of-tree menus in a `data-dojo-portal` container or
map that selector in the host build as Roam does.

For single-file clients with a strict CSP, `@dojofoo/ui/hosted-build`
bundles the UI and emits the course client, tool definitions and Kyoshi
instructions. [UIX's build adapter](../../packages/uix/hosted-assets.mjs)
extracts legacy styles and adapts Monaco to the host CSP. Review these
transforms when upgrading Monaco, Zod or Vite.

## Local Pi Roam installation

Use Node.js 26.15.1 or later. The workspace links the plugin to the CLI source
package. Build the CLI before opening Courses.

```sh
pnpm install --frozen-lockfile
pnpm --filter dojofoo... build
pnpm --filter @dojofoo/roam-plugin build
pnpm --filter @dojofoo/roam-plugin check
pi-roam plugin install "$PWD/packages/pi-roam-plugin"
```

Roam loads that folder directly. Rebuild and run `pi-roam apply` after edits.
Opening Courses reuses a compatible server or starts the plugin's CLI. Set
`DOJO_CLI` before starting Roam to test another JavaScript entry point.

## Compatibility checks

Roam's [composer](../../packages/pi-roam-plugin/web/composer.tsx) uses native
footer slots. Icon placement and saving before Send still depend on Roam's
markup. The [Home fallback](../../packages/pi-roam-plugin/web/navigation.tsx)
is for the single tile in Roam 1.10. Keep those assumptions in the plugin.

Each mount has separate editor models. Monaco applies syntax colors across
one runtime, so use the same preferences for simultaneous editors that share
a bundle. Roam shares them between its settings panel and the course.

Run `pnpm --filter @dojofoo/roam-plugin test:host` after building the CLI
and plugin. It exercises Roam and opens two independent libraries in one
browser page. Check the Editor preview, location picker and kata screenshots
when updating Roam.

The host test uses Playwright Chromium, a local test provider and a live course download.
Set `ROAM_BROWSER=chrome` for installed Chrome, `ROAM_SHOTS` for screenshots or
`ROAM_PLUGIN` to the unpacked package directory to test a tarball.

For an upgrade test, set `ROAM_UPGRADE_FROM` to an unpacked previous release and run
`pnpm --filter dojofoo test:smoke`. It opens the old plugin, changes lessons in
standalone Dojo, then restarts Pi with the new plugin and checks the lesson and chat.
