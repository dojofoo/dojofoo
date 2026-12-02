# Antigravity as a coding agent for Sensei and Kyoshi

Status: implemented through native ACP; verified on macOS with agy 1.5.22.

Antigravity exposes `agy acp`, an ACP v1 server over stdio. Dojofoo binds the
installed executable to the existing AI SDK ACP harness bridge. Both personas
use the same harness/model/session path as the other coding agents.

`@dojofoo/agents/acp` exports `createLocalACP`, implemented in
`packages/harness/src/local-acp.ts`. Additional local ACP agents can reuse this
transport with their own model, instruction, permission and tool-name mappings.
ACP compatibility alone does not establish those mappings or pass conformance.
The registry's `acp.args` records a known agent's launch command and supplies the
onboarding “via ACP” label. Cursor and Grok retain their existing adapters.

## Antigravity profile

- Uses the installed `agy` and its native sign-in; installs no second copy.
- Discovers account models and the current default from ACP `session/new`.
  The model IDs already include thinking levels, so they are shown as separate
  choices. Selection uses `session/set_model`.
- Supplies system instructions through `_meta.antigravity.systemPrompt.append`.
- Resolves host tools named `mcp_ai-sdk-harness-tools_<name>` against the current
  host-tool catalog, removing Antigravity's injected `toolSummary` input field.
- Kyoshi uses full permissions. Sensei uses `allow-reads`, refuses write/shell
  approvals, and runs in a private home without the user's rules or settings.
  On macOS that home links `Library/Keychains`, allowing native sign-in without
  copying credentials. Other operating systems have not been verified.

## Verification

Run `pnpm --filter @dojofoo/harness test:agy` with an installed, signed-in CLI.
This explicitly opts into real inference. The live suite checks model discovery,
host-tool input/output and resume in both modes, Kyoshi file creation, Sensei
file/shell refusal, and cancellation in both modes. The registry records these
native tier-B results separately from loopback tier-A conformance; Antigravity
has no loopback configuration in this repository.

Model discovery and host-tool name validation also have deterministic tests in
`packages/harness/test/models.test.ts` and `local-acp.test.ts`.

Official reference: https://antigravity.google/docs/ide/extensions/acp
