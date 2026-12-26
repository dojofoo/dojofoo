# Changelog

## [0.1.6]

### Patch Changes

- 3b069cb: Install Dojo with the Pi Roam plugin and start it automatically when Courses opens. Reuse an existing compatible server.
- Updated dependencies [3b069cb]
- Updated dependencies [3b069cb]
  - dojofoo@0.8.3

## [0.1.5]

### Patch Changes

- c3e238b: Group private chats in Coding by course, chapter and lesson. Use Open in Dojo.foo from the toolbar or session menu to resume a course or draft from its chat.

## [0.1.4]

### Patch Changes

- e448782: Keep the chapter list behind the main panel as it slides and fades between a course and the dashboard.

## [0.1.3]

### Patch Changes

- fa11512: Keep the verified course chat in the inspector and save kata edits before sending from either view.
  Isolate course navigation and appearance per host, share the editor settings with standalone Dojo, and restore clicks on Roam’s location picker.

## [0.1.2]

### Patch Changes

- 1b64175: Fix installation through `pi-roam plugin install npm:@dojofoo/roam-plugin` by keeping private workspace packages out of the npm manifest.

## [0.1.1]

### Patch Changes

- e263d12: Ask Sensei to run a fresh check on the latest saved kata even when the learner repeats a question.
- 2460e41: Update the Pi agent and Roam SDK to 1.12.0, resolve dependency security advisories and prepare the Pi Roam Courses plugin for npm installation. Use dojofoo 0.8.0 or later to share course progress across hosts.
- 2460e41: Use browser Back, Forward and refresh in Roam Courses. Links to the library, Explore, previews, course runs and drafts now use readable route names. Existing trial links still work.
  
  Use Roam’s Home and composer slots, keep Dojo themes inside Courses and protect unsaved edits when navigating back within the app.

## [0.1.0]

- Added the shared Courses library and learning workspace, private Sensei sessions, a chat inspector and read-only A2UI learning cards.
