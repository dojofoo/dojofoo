# @dojofoo/web

## 0.1.6

### Patch Changes

- 7d45ebb: Keep the ScrollLaunch icon and name centered and fully visible in both themes.
- Updated dependencies [7d45ebb]
  - @dojofoo/uix@0.2.11
  - @dojofoo/ui@0.2.13

## 0.1.5

### Patch Changes

- 3b069cb: Install Dojo with the Pi Roam plugin and start it automatically when Courses opens. Reuse an existing compatible server.
- Updated dependencies [3b069cb]
  - @dojofoo/ui@0.2.12

## 0.1.4

### Patch Changes

- 2460e41: Choose a package runner in Quickstart and find separate installation guides for standalone Dojo and Pi Roam.
- Updated dependencies [2460e41]
- Updated dependencies [2460e41]
  - @dojofoo/uix@0.2.10
  - @dojofoo/ui@0.2.11

## 0.1.3

### Patch Changes

- abf0742: Move the course catalog to `/courses` and redirect old dojo links to published course overviews. Keep the Pydantic and Effect guides available under `/docs/courses` while their listings are unavailable.
  
  Read the course catalog from the marketplace API at request time. Registered interactive courses can show their authored artwork, shader and lesson count.
- Updated dependencies [abf0742]
  - @dojofoo/uix@0.2.9
  - @dojofoo/ui@0.2.10

## 0.1.2

### Patch Changes

- b075b26: Add explicit Article metadata and Git-backed, machine-readable update dates to documentation and authoring pages, with matching visible dates.
- 318f0cc: Show the VibeKing rank badge with matching light and dark variants, keeping its background and outline hidden in dark mode.
- Updated dependencies [b075b26]
- Updated dependencies [318f0cc]
  - @dojofoo/uix@0.2.8
  - @dojofoo/ui@0.2.9

## 0.1.1

### Patch Changes

- 45c3c62: Hide the VibeKing badge's hype metric and add a theme-aware Smol Launch badge with its name centered and its Featured on line removed.
- Updated dependencies [45c3c62]
  - @dojofoo/uix@0.2.7
  - @dojofoo/ui@0.2.8

## 0.1.0

### Minor Changes

- b074155: Run the web function on Node.js 24, whose bundled OpenSSL supports hybrid post-quantum TLS. Align the web package runtime requirement with the deployed function.
  
  Update workspace security overrides for process-spawning, glob-matching and minification dependencies. Retain the audited WebSocket adapter constraints until a coordinated runtime packaging migration passes the packed-install gate.

### Patch Changes

- @dojofoo/ui@0.2.7

## 0.0.11

### Patch Changes

- cf289aa: Update compatible build, test, documentation and slide tooling. Retain the audited Eve runtime and pnpm 10 toolchain for a separate coordinated migration.
- 4d4015b: Update compatible production libraries while retaining the matched AI SDK adapter set and audited runtime dependencies for a coordinated migration.
- Updated dependencies [cf289aa]
- Updated dependencies [4d4015b]
  - @dojofoo/uix@0.2.6
  - @dojofoo/ui@0.2.6

## 0.0.10

### Patch Changes

- f561d73: Show ScrollLaunch beside VibeKing with a borderless badge that centers the name and adapts to light and dark themes.
- Updated dependencies [9413de1]
- Updated dependencies [f561d73]
  - @dojofoo/ui@0.2.5
  - @dojofoo/uix@0.2.5

## 0.0.9

### Patch Changes

- 3960f2e: Draw a course's lesson-by-lesson numbers as one chart of stepped areas instead of a bar per lesson, so any number of lessons reads cleanly with no overlapping or misshapen bars. Reached and finished show together under an always-visible legend. Every second lesson is a shade off.
  
  A course's chapters are dotted lines between their lessons, numbered along a top axis, with the lessons numbered along the bottom. Pointing at a lesson, or moving with the arrow keys, reads the lesson out. Pointing at a chapter's number reads out how many reached the chapter and how many finished it. Only the plot scrolls, and only when lessons would be narrower than 3px.
- 523272c: Serve each docs page's Markdown at its address + .md, link it and the llms.txt from the page, and answer agents that ask for Markdown
- 22caaeb: Docs pages keep their search snippet to whole sentences within 160 characters, so an API page no longer sends
  its whole operation description. The API pages are titled by the Course API ("Check health – Course API", the
  index "Course API reference") and the authoring index "Authoring courses".
- 2821986: The docs page's Open menu uses the shared dropdown, so it has its card, shadow and keyboard focus instead of floating unstyled over the page's contents. The search palette picks between Courses and Docs with the editor's tabs: the open tab is joined to its results under the brand line, so it is clear where the search looks.
- b2b922a: The home page's line under the quote says a dojo you build can include an AI sensei of your own, and drops
  "Any dojo you can install, you can master."
- 9afc1e7: Draw the topography shader (the landing page footer and topography course cards) without broken lines on phones with Mali GPUs. Its noise hash now uses only whole numbers float32 holds exactly, so every GPU gives a grid corner the same value from both sides. The map keeps its look but its shapes change.
- Updated dependencies [f3f29b7]
- Updated dependencies [3960f2e]
- Updated dependencies [523272c]
- Updated dependencies [2821986]
- Updated dependencies [b2b922a]
- Updated dependencies [9afc1e7]
  - @dojofoo/ui@0.2.4
  - @dojofoo/uix@0.2.4

## 0.0.8

### Patch Changes

- 98f2f8a: Show a "Praised and Featured on" section on the landing page after Top courses, with the VibeKing badge. In dark mode the badge drops its box, border and "Featured on" line, and shows VibeKing's logo beside its wordmark, flush with the heading.
- 318c4d3: Refresh workspace dependencies, upgrade the website and UI frameworks, and use patched transitive dependencies for the known security advisories. Retain the audited Eve runtime and native adapter versions and their compatibility patches.
- 8435ed5: Send security headers with every page of the website: a starter Content-Security-Policy that stops other sites framing it and blocks plugins and base-URL rewrites, X-Frame-Options for older browsers, and X-Content-Type-Options.
- Updated dependencies [98f2f8a]
- Updated dependencies [318c4d3]
  - @dojofoo/uix@0.2.3
  - @dojofoo/ui@0.2.3

## 0.0.7

### Patch Changes

- 7e45612: Keep a long course's reach chart readable on narrow screens. The Reached and Finished switch keeps its full words on phones. Pointing at a bar names it on one line, number first, so the chart no longer moves. The keyboard can scroll the bars. As before, only the bars scroll and fade at their edges, and the axis stays in place.
- d5ab06a: Generate smoother small favicons from the SVG and provide seven ICO resolutions, with matching website and Storybook metadata.
- Updated dependencies [7e45612]
- Updated dependencies [584bd27]
- Updated dependencies [d5ab06a]
- Updated dependencies [a356c40]
  - @dojofoo/uix@0.2.2
  - @dojofoo/ui@0.2.2

## 0.0.6

### Patch Changes

- 3358a45: Inline initial route CSS and defer the footer shader until it approaches the viewport. Restore standalone catalog controls and empty states with Tailwind styling, keep navigation aligned across scrolling pages, and place the footer quote mark beside its text. Restore themed Shiki code frames and tabs without Monaco, simplify API parameter lists, and match parameter header typography to code while preserving description-sized values and muted type annotations.
- Updated dependencies [48af084]
- Updated dependencies [f68cf54]
- Updated dependencies [bf7cd76]
- Updated dependencies [3358a45]
  - @dojofoo/uix@0.2.1
  - @dojofoo/ui@0.2.1

## 0.0.5

### Patch Changes

- f08214c: The home page ends with the questions people ask about Dojo.foo, now including what "dojo" means, with FAQPage data.
- 6458235: `add` reads the security checks of the exact version it downloaded, which the course API now runs first when it hasn't checked that version, asks before installing a version no check is for, checks with telemetry off too, and says so when the checks are unavailable.
- 8b234ee: Mark the document with `data-hydrated` once the website has hydrated, so browser tests wait for an interactive page instead of an idle network.
- b374515: Speed up the public website with responsive static AVIF/WebP preview artwork, smaller website-only styles and fonts, deferred documentation and animation code, and a single icon family in the website bundle. Preserve the shared app and Storybook icon choices, navigation, and brand themes. Keep Iosevka on the documentation route only and update the home page FAQ.
- Updated dependencies [f08214c]
- Updated dependencies [1af0002]
- Updated dependencies [55cf41b]
- Updated dependencies [f08214c]
- Updated dependencies [f08214c]
- Updated dependencies [f08214c]
- Updated dependencies [6458235]
- Updated dependencies [f08214c]
- Updated dependencies [68d9304]
- Updated dependencies [f08214c]
- Updated dependencies [37b5b50]
- Updated dependencies [881c61f]
- Updated dependencies [b374515]
  - @dojofoo/ui@0.2.0
  - @dojofoo/uix@0.2.0

## 0.0.4

### Patch Changes

- abe8e5f: Prerender the landing illustration without Monaco or application hydration, keep its card shader live, and expose named logos and a concise illustration in the accessibility tree. Deduplicate website CSS presets and minify locally served editor assets with fingerprinted cache URLs.
- Updated dependencies [abe8e5f]
  - @dojofoo/uix@0.1.1
  - @dojofoo/ui@0.1.1

## 0.0.3

### Patch Changes

- 7f58b64: Generate ICO and PNG favicon fallbacks from the SVG, share icon declarations between the website and search sandbox, and align the homepage Open Graph URL with its canonical URL. Update the sandbox with verified Search Console setup, the unpublished catalog and Google's indexing conditions.
- Updated dependencies [ea5f1db]
- Updated dependencies [e9f028f]
- Updated dependencies [ea5f1db]
- Updated dependencies [f52a74f]
- Updated dependencies [ef7bae5]
- Updated dependencies [7f58b64]
  - @dojofoo/ui@0.1.0
  - @dojofoo/uix@0.1.0

## 0.0.2

### Patch Changes

- fb55e99: The website is versioned like the packages it's built from: a release tags it (`@dojofoo/web@x.y.z`), and the release run promotes that commit's deployment to dojo.foo. The release workflow uses changesets/action v2's inputs (`publish-script`, `version-script`), which push the tags and report private packages' tags as published, and checks the CLI on npm only when a new version of it was published.
- af900ba: Prerender the landing, course catalog, and public documentation with cached documentation loader data and preload the primary navigation. Refresh the initial catalog snapshot from the API while retaining router view transitions and browser history. Rename the landing action to Start learning.
  
  Normalize sitemap URLs, let crawlers read authentication pages' noindex directives, and distinguish the SEO sandbox's next-build metadata from its deployment audit. Keep unpublished courses private.
  
  Regenerate the API reference after the dependency update and restore build compatibility with the updated React and Base UI types. Restore the SDK versions compatible with the existing chat and agent adapters and retain the audited runtime dependency pin.
- Updated dependencies [6207895]
- Updated dependencies [01317a9]
- Updated dependencies [01317a9]
- Updated dependencies [af900ba]
  - @dojofoo/ui@0.0.5
  - @dojofoo/uix@0.0.4
