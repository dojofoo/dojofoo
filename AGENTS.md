# Repository workflow

Follow the standing rules in `~/Code/tomsiwik/WORKFLOW.md`.

## UI implementation and verification

Reuse the existing UIX compositions, including the learning workspace's mentor,
composer, material frame and native controls. A different content format is not
permission to create another page layout.

Author new styling with Tailwind utilities and the shared theme. Do not introduce
named-class component CSS or embedded stylesheet strings. Remaining legacy styles
are unfinished migration work tracked in `.prd/0114-tailwind-only.md`.

Tests must test behavior or characterize existing observable contracts. Do not
assert CSS classes, utility strings, stylesheet text, DOM nesting or pixel
geometry. Use screenshots for visual review, not as proof from a style test.

Main is the trunk. Feature PR merges build staging; they do not authorize production.
Changesets prepares the release PR and creates version tags after it is merged.
The web tag `@dojofoo/web@<version>` must exist on its version commit before that
commit may serve `dojo.foo`. Vercel promotes the staged build through its required
GitHub Deployment Check. Never promote first and tag afterwards, or substitute
the latest main commit for the tagged commit. No Vercel token belongs in GitHub
Actions for this process.

Read [the release contract](docs/architecture/releases.md) before changing release
workflows, Changesets configuration, or Vercel deployment settings. Keep the
workflow, remote check, and that document aligned; verify the deployed commit and
health endpoint before claiming a release succeeded.
