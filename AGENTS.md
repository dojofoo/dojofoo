# Repository workflow

Follow the standing rules in `~/Code/tomsiwik/WORKFLOW.md`.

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
