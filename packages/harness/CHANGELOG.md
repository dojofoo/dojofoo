# @dojofoo/harness

## 0.2.9

### Patch Changes

- 2460e41: Update the Pi agent and Roam SDK to 1.12.0, resolve dependency security advisories and prepare the Pi Roam Courses plugin for npm installation. Use dojofoo 0.8.0 or later to share course progress across hosts.

## 0.2.8

### Patch Changes

- b074155: Run the web function on Node.js 24, whose bundled OpenSSL supports hybrid post-quantum TLS. Align the web package runtime requirement with the deployed function.
  
  Update workspace security overrides for process-spawning, glob-matching and minification dependencies. Retain the audited WebSocket adapter constraints until a coordinated runtime packaging migration passes the packed-install gate.

## 0.2.7

### Patch Changes

- 4d4015b: Update compatible production libraries while retaining the matched AI SDK adapter set and audited runtime dependencies for a coordinated migration.

## 0.2.6

### Patch Changes

- 9413de1: Support Antigravity through native ACP, discover its available models, and label ACP agents during setup. Restore settings frames and stable section navigation, and let cramped slide descriptions collapse or share the available height.
- Updated dependencies [9413de1]
  - @dojofoo/protocol@0.1.5
  - @dojofoo/config@0.3.7

## 0.2.5

### Patch Changes

- Updated dependencies [f3f29b7]
  - @dojofoo/config@0.3.6

## 0.2.4

### Patch Changes

- 318c4d3: Refresh workspace dependencies, upgrade the website and UI frameworks, and use patched transitive dependencies for the known security advisories. Retain the audited Eve runtime and native adapter versions and their compatibility patches.
- Updated dependencies [318c4d3]
  - @dojofoo/config@0.3.5
  - @dojofoo/protocol@0.1.4

## 0.2.3

### Patch Changes

- 584bd27: The model menu names what runs. A conversation without a model shows the agent's own default as "Default (Opus 5.5)" with its effort, and checks it in the list; the agent's default is Claude Code's own "Default", the model a new conversation starts on (Codex's config.toml, Pi's settings, OpenCode's own pick), else the one Codex's catalog marks. A new conversation also starts at the effort the agent is configured with (Codex's model_reasoning_effort, Pi's defaultThinkingLevel), which Sensei, run without the user's configuration, didn't use before.

  Sign-in appears only when the agent can't run: "Sign in to <agent>" when it is signed in to nothing, a model whose login lapsed opens that provider's sign-in, and a failed turn that needs a login offers it. The model menu has no "Sign in…" row, and the dialog offers only the agent's own browser or subscription sign-ins, no API keys.

  The model menu's rows, labels and hover match the account menu's: 32px rows (44px with a second line), the body size in the text color, the hover color behind only the row under the pointer, the chosen row in a heavier weight. A coding agent's effort levels fit on a line of their own without shortening.
- Updated dependencies [584bd27]
  - @dojofoo/protocol@0.1.3
  - @dojofoo/config@0.3.4

## 0.2.2

### Patch Changes

- 48af084: Sign a coding agent in from the composer. Pi and Codex list the accounts they can use and sign in to one: a browser sign-in shows its page (or a code to enter), an API key is asked for in a password field. The agent saves the login where it keeps its own and renews it itself. An agent signed in to nothing shows "Sign in to <agent>" where the model menu would be, the model menu has a "Sign in…" row, and a failed turn that needs a login offers the same sign-in. A lapsed Pi login now reads "Sign in to GitHub Copilot again".

  The harness's sign-in is Pi's interface: `agentAccess(agent)` from `@dojofoo/harness/adapters` lists providers as Pi's model runtime does and logs in through Pi's `AuthInteraction` (events to show, questions to answer). Pi runs its own login; Codex runs its app-server's (`account/read`, `account/login/start`). The session API serves it under `/agents/{id}/providers` and `/logins`, with the page's launch token. Protocol carries Pi's sign-in types in their JSON form, and the harness build fails if they stop matching Pi's.
- f68cf54: Model discovery moves from `@dojofoo/agents` into `@dojofoo/harness`, where the runtime design puts it, and is exported from `@dojofoo/harness/adapters`. The `@dojofoo/agents/eve/models` entry is removed. Nothing changes for learners or authors.
- bf7cd76: OpenCode signs in from the composer too, through Sensei's OpenCode server: any of its providers takes an API key, and the ones with a sign-in of their own (ChatGPT, GitHub Copilot, GitLab, xAI, …) open it in the browser after their questions (GitHub.com or Enterprise, say), pasting back a code where the page shows one. OpenCode saves the login in the user's data folder, which Sensei's OpenCode reads. A provider whose key needs more than the key (Azure's resource name) points to OpenCode's own terminal. The sign-in dialog's fields get an outline outside the onboarding.
- Updated dependencies [48af084]
  - @dojofoo/protocol@0.1.2
  - @dojofoo/config@0.3.3

## 0.2.1

### Patch Changes

- 1af0002: Every coding agent gets the same model menu. A long model list can be searched, and a model the agent can't run now is listed last, muted, with what to do ("Sign in to GitHub Copilot again: run pi, then /login", "Not in your GitHub Copilot plan"). A conversation without a model no longer shows the first model as chosen, and a model without a default effort of its own shows Default until a level is picked.
  
  Pi starts a new conversation on the default model in its settings.json while that model can run, else on the first one that can, instead of on a model whose expired sign-in Sensei can't renew. OpenCode lists its models by name with their reasoning variants as efforts, from the copy Sensei runs, and a new conversation names the model OpenCode picks itself. Kyoshi's conversations start on the same configured model as Sensei's.
  
  Onboarding shows an agent found on this machine that Dojo can't teach through yet (Cursor, Antigravity) as not supported instead of offering it.
- 37b5b50: A conversation no longer stays busy forever when the end of its turn goes unreported, and a lesson's opening turn that already ran isn't sent again.
- Updated dependencies [1af0002]
- Updated dependencies [3e499bf]
- Updated dependencies [f08214c]
- Updated dependencies [f08214c]
  - @dojofoo/protocol@0.1.1
  - @dojofoo/config@0.3.2

## 0.2.0

### Minor Changes

- ea5f1db: Sensei runs on Eve like Kyoshi, and every coding agent dojofoo offers runs both, after passing conformance. Each workspace has one coding agent, chosen in the composer.
  
  Sensei cannot write the solution file, and a change made while Sensei works is restored and named.
  
  Pages are addressed by draft and by course run, open their conversation by themselves, and list earlier ones in a history menu.
  
  Course evaluation runs in the UI on the draft's coding agent, with one consent switch, and `dojofoo kyoshi evaluate` is gone.
  
  The internal packages are `@dojofoo/harness` (formerly `@dojofoo/agent` and `@dojofoo/agent-api`) and `@dojofoo/agents` (formerly `@dojofoo/authoring`).
- ea5f1db: Kyoshi runs on Eve 1.0 (`1.0.0-rc.1`), and its chat is Eve's own. `@dojofoo/agent` embeds the new release with its native compaction, terminal-stop, distribution and managed-project patches ported, and exports Eve's 1.0 entry points (`events`, `sessions`, `workflow`, `tanstack`, …) directly instead of through one-line wrappers.
  
  The agent API keeps its coding agents and sessions, and a session's conversation is now Eve's: `/api/v1/workspaces/{workspaceId}/sessions/{sessionId}/eve/…` forwards that session's own Eve routes to its host, and the authoring chat uses `useEveAgent` against it. Eve resumes the conversation, streams it, takes answers and cancels turns, so the AG-UI translation (`/runs`, `/events`, `/messages`), the resume logic and the legacy `/api/authoring/eve` routes are gone. A message sent while Kyoshi works steers the turn, as in Eve, instead of waiting in a queue. Page context travels as Eve's `clientContext`.
  
  A conversation Eve 1.0 can't continue (one an older Eve built, one that ended, or one on a coding agent that's no longer selected) is replaced by a new conversation instead of leaving the chat on an error. The old conversation stays on disk; the read-only viewer for pre-0.69 archives is removed, since Eve 1.0 no longer reads that format. Selecting another coding agent restarts the course's Kyoshi server, and a Kyoshi server that exits on its own starts again on the next request.
  
  Native harness processes stop with their server: a parked question resumes in the sandbox that owns its processes, and a local sandbox kills every process group its commands started, also when the server exits. Harnesses that only compact on their own (Codex, Cursor, Grok, FX) no longer fail a turn when Eve asks to compact. The retired ACP Kyoshi chat routes (`/api/authoring/workspace`, `/session`, `/introduction`, `/messages`, `/answers`) and the experimental local process host (`registerLocalProcessHost`, `requestLocalProcessHost`) are removed.
  
  Kyoshi runs on Claude Code through the official `@ai-sdk/harness-claude-code` adapter and its native login. FX runs on macOS without GNU coreutils: its adapter's one GNU-only `chmod` call is patched instead of requiring coreutils.
  
  A coding agent installs itself even when an earlier dojofoo left its shared install built by another pnpm version, which used to fail every Kyoshi turn on OpenCode with `ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY`. Kyoshi shows a conversation it found or started itself even when the page doesn't put it in the URL. A dojofoo or Kyoshi server whose output is gone (its terminal closed, or the UI that started it died) stops on SIGTERM instead of running at full CPU forever.
- ef7bae5: Sensei's model menu lists each model with its version and description, as the coding agent does (Claude Code through its Agent SDK), and lets the learner choose the model's effort.

### Patch Changes

- e9f028f: A question the agent cancelled says "× Cancelled" in its own footer instead of an error line under it.
- Updated dependencies [ea5f1db]
- Updated dependencies [ef7bae5]
  - @dojofoo/protocol@0.1.0
  - @dojofoo/config@0.3.1

## 0.1.1

### Patch Changes

- af900ba: Prerender the landing, course catalog, and public documentation with cached documentation loader data and preload the primary navigation. Refresh the initial catalog snapshot from the API while retaining router view transitions and browser history. Rename the landing action to Start learning.
  
  Normalize sitemap URLs, let crawlers read authentication pages' noindex directives, and distinguish the SEO sandbox's next-build metadata from its deployment audit. Keep unpublished courses private.
  
  Regenerate the API reference after the dependency update and restore build compatibility with the updated React and Base UI types. Restore the SDK versions compatible with the existing chat and agent adapters and retain the audited runtime dependency pin.

## 0.1.0

### Minor Changes

- Publish the agent and authoring runtime required by CLI installations. Support
  editable master courses, portable Kyoshi definitions, chapter-based course
  material, isolated lesson trials, and durable authoring question/queue recovery.
