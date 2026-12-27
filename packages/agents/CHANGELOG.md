# @dojofoo/agents

## 0.2.10

### Patch Changes

- 3b069cb: Use one course SDK for the MDX catalogue, validation, typed custom views and browser controls. Kyoshi uses the same component definitions as the course reader. Native lessons keep the shared Dojo interface.

## 0.2.9

### Patch Changes

- 2460e41: Update the Pi agent and Roam SDK to 1.12.0, resolve dependency security advisories and prepare the Pi Roam Courses plugin for npm installation. Use dojofoo 0.8.0 or later to share course progress across hosts.
- Updated dependencies [2460e41]
  - @dojofoo/harness@0.2.9

## 0.2.8

### Patch Changes

- b074155: Run the web function on Node.js 24, whose bundled OpenSSL supports hybrid post-quantum TLS. Align the web package runtime requirement with the deployed function.
  
  Update workspace security overrides for process-spawning, glob-matching and minification dependencies. Retain the audited WebSocket adapter constraints until a coordinated runtime packaging migration passes the packed-install gate.
- Updated dependencies [b074155]
  - @dojofoo/harness@0.2.8

## 0.2.7

### Patch Changes

- 4d4015b: Update compatible production libraries while retaining the matched AI SDK adapter set and audited runtime dependencies for a coordinated migration.
- Updated dependencies [4d4015b]
  - @dojofoo/harness@0.2.7

## 0.2.6

### Patch Changes

- 9413de1: Support Antigravity through native ACP, discover its available models, and label ACP agents during setup. Restore settings frames and stable section navigation, and let cramped slide descriptions collapse or share the available height.
- Updated dependencies [9413de1]
  - @dojofoo/harness@0.2.6
  - @dojofoo/protocol@0.1.5
  - @dojofoo/config@0.3.7

## 0.2.5

### Patch Changes

- 4c3c616: Publish the CLI again: its prepared Kyoshi and Sensei servers no longer carry the Claude Agent SDK's native binary for the machine that built them (about 220 MB each). Nothing ran it, since model discovery uses the installed Claude CLI, and it pushed the package past npm's publish limit. The tarball drops from 296 MB to 92 MB.
- Updated dependencies [f3f29b7]
  - @dojofoo/config@0.3.6
  - @dojofoo/harness@0.2.5

## 0.2.4

### Patch Changes

- 318c4d3: Refresh workspace dependencies, upgrade the website and UI frameworks, and use patched transitive dependencies for the known security advisories. Retain the audited Eve runtime and native adapter versions and their compatibility patches.
- Updated dependencies [318c4d3]
  - @dojofoo/config@0.3.5
  - @dojofoo/harness@0.2.4
  - @dojofoo/protocol@0.1.4

## 0.2.3

### Patch Changes

- Updated dependencies [584bd27]
  - @dojofoo/harness@0.2.3
  - @dojofoo/protocol@0.1.3
  - @dojofoo/config@0.3.4

## 0.2.2

### Patch Changes

- f68cf54: Model discovery moves from `@dojofoo/agents` into `@dojofoo/harness`, where the runtime design puts it, and is exported from `@dojofoo/harness/adapters`. The `@dojofoo/agents/eve/models` entry is removed. Nothing changes for learners or authors.
- Updated dependencies [48af084]
- Updated dependencies [f68cf54]
- Updated dependencies [bf7cd76]
  - @dojofoo/harness@0.2.2
  - @dojofoo/protocol@0.1.2
  - @dojofoo/config@0.3.3

## 0.2.1

### Patch Changes

- 1af0002: Every coding agent gets the same model menu. A long model list can be searched, and a model the agent can't run now is listed last, muted, with what to do ("Sign in to GitHub Copilot again: run pi, then /login", "Not in your GitHub Copilot plan"). A conversation without a model no longer shows the first model as chosen, and a model without a default effort of its own shows Default until a level is picked.
  
  Pi starts a new conversation on the default model in its settings.json while that model can run, else on the first one that can, instead of on a model whose expired sign-in Sensei can't renew. OpenCode lists its models by name with their reasoning variants as efforts, from the copy Sensei runs, and a new conversation names the model OpenCode picks itself. Kyoshi's conversations start on the same configured model as Sensei's.
  
  Onboarding shows an agent found on this machine that Dojo can't teach through yet (Cursor, Antigravity) as not supported instead of offering it.
- f08214c: The authoring footer drops Evaluation settings and its dialog; Trial is its main button.
- f08214c: Kyoshi's composer has the same model and effort menu as Sensei's: Kyoshi runs on the conversation's model and effort from the next turn, and a new conversation starts on the workspace's last choice.
- f08214c: Sensei's model menu shows each Claude Code model's default effort, picks the effort with the shared segmented control, drops the keyboard hints and Claude Code's "(recommended)" label; a cancelled question says so in the brand color and mutes its options.
- Updated dependencies [1af0002]
- Updated dependencies [3e499bf]
- Updated dependencies [f08214c]
- Updated dependencies [f08214c]
- Updated dependencies [37b5b50]
  - @dojofoo/harness@0.2.1
  - @dojofoo/protocol@0.1.1
  - @dojofoo/config@0.3.2

## 0.2.0

### Minor Changes

- ea5f1db: Sensei runs on Eve like Kyoshi, and every coding agent dojofoo offers runs both, after passing conformance. Each workspace has one coding agent, chosen in the composer.
  
  Sensei cannot write the solution file, and a change made while Sensei works is restored and named.
  
  Pages are addressed by draft and by course run, open their conversation by themselves, and list earlier ones in a history menu.
  
  Course evaluation runs in the UI on the draft's coding agent, with one consent switch, and `dojofoo kyoshi evaluate` is gone.
  
  The internal packages are `@dojofoo/harness` (formerly `@dojofoo/agent` and `@dojofoo/agent-api`) and `@dojofoo/agents` (formerly `@dojofoo/authoring`).
- ef7bae5: Sensei's model menu lists each model with its version and description, as the coding agent does (Claude Code through its Agent SDK), and lets the learner choose the model's effort.

### Patch Changes

- ea5f1db: Kyoshi runs on Eve 1.0 (`1.0.0-rc.1`), and its chat is Eve's own. `@dojofoo/agent` embeds the new release with its native compaction, terminal-stop, distribution and managed-project patches ported, and exports Eve's 1.0 entry points (`events`, `sessions`, `workflow`, `tanstack`, …) directly instead of through one-line wrappers.
  
  The agent API keeps its coding agents and sessions, and a session's conversation is now Eve's: `/api/v1/workspaces/{workspaceId}/sessions/{sessionId}/eve/…` forwards that session's own Eve routes to its host, and the authoring chat uses `useEveAgent` against it. Eve resumes the conversation, streams it, takes answers and cancels turns, so the AG-UI translation (`/runs`, `/events`, `/messages`), the resume logic and the legacy `/api/authoring/eve` routes are gone. A message sent while Kyoshi works steers the turn, as in Eve, instead of waiting in a queue. Page context travels as Eve's `clientContext`.
  
  A conversation Eve 1.0 can't continue (one an older Eve built, one that ended, or one on a coding agent that's no longer selected) is replaced by a new conversation instead of leaving the chat on an error. The old conversation stays on disk; the read-only viewer for pre-0.69 archives is removed, since Eve 1.0 no longer reads that format. Selecting another coding agent restarts the course's Kyoshi server, and a Kyoshi server that exits on its own starts again on the next request.
  
  Native harness processes stop with their server: a parked question resumes in the sandbox that owns its processes, and a local sandbox kills every process group its commands started, also when the server exits. Harnesses that only compact on their own (Codex, Cursor, Grok, FX) no longer fail a turn when Eve asks to compact. The retired ACP Kyoshi chat routes (`/api/authoring/workspace`, `/session`, `/introduction`, `/messages`, `/answers`) and the experimental local process host (`registerLocalProcessHost`, `requestLocalProcessHost`) are removed.
  
  Kyoshi runs on Claude Code through the official `@ai-sdk/harness-claude-code` adapter and its native login. FX runs on macOS without GNU coreutils: its adapter's one GNU-only `chmod` call is patched instead of requiring coreutils.
  
  A coding agent installs itself even when an earlier dojofoo left its shared install built by another pnpm version, which used to fail every Kyoshi turn on OpenCode with `ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY`. Kyoshi shows a conversation it found or started itself even when the page doesn't put it in the URL. A dojofoo or Kyoshi server whose output is gone (its terminal closed, or the UI that started it died) stops on SIGTERM instead of running at full CPU forever.
- Updated dependencies [ea5f1db]
- Updated dependencies [e9f028f]
- Updated dependencies [ea5f1db]
- Updated dependencies [ef7bae5]
  - @dojofoo/harness@0.2.0
  - @dojofoo/protocol@0.1.0
  - @dojofoo/config@0.3.1

## 0.1.2

### Patch Changes

- 6207895: Run the local dashboard through the bundled Portless dependency, guide first-time setup with automatic agent discovery, and retain workspace and course progress through stable course and session routes.
  
  Share the authoring sidebar with Storybook, support chapters and lesson renaming, scaffold course README.md and chapter/lesson INTRO files from templates, and add dashboard course deletion menus. Reuse the shared navigation, scrolling, card editor, slide presentation, and error-page components across the local UI and website.
  
  Collapsed sidebars hide full-size cards and custom file trees while retaining their expanded state; authoring keeps the shared icon rail.
- af900ba: Prerender the landing, course catalog, and public documentation with cached documentation loader data and preload the primary navigation. Refresh the initial catalog snapshot from the API while retaining router view transitions and browser history. Rename the landing action to Start learning.
  
  Normalize sitemap URLs, let crawlers read authentication pages' noindex directives, and distinguish the SEO sandbox's next-build metadata from its deployment audit. Keep unpublished courses private.
  
  Regenerate the API reference after the dependency update and restore build compatibility with the updated React and Base UI types. Restore the SDK versions compatible with the existing chat and agent adapters and retain the audited runtime dependency pin.
- Updated dependencies [6207895]
- Updated dependencies [af900ba]
  - @dojofoo/config@0.3.0
  - @dojofoo/agent@0.1.1

## 0.1.1

### Patch Changes

- Updated dependencies [9b85745]
- Updated dependencies [b55d1a4]
  - @dojofoo/config@0.2.0

## 0.1.0

### Minor Changes

- Publish the agent and authoring runtime required by CLI installations. Support
  editable master courses, portable Kyoshi definitions, chapter-based course
  material, isolated lesson trials, and durable authoring question/queue recovery.
- Include the tested OpenCode bridge and scaffold ignore rules in npm artifacts.

### Patch Changes

- Updated dependencies [5067020]
- Updated dependencies
  - @dojofoo/config@0.1.0
  - @dojofoo/agent@0.1.0
