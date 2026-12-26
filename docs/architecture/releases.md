# Release contract

`main` is the trunk. Feature PR merges build staging. A version tag authorizes
production; a branch push alone never does. Changesets owns versions and tags.
Vercel owns website promotion through its installed GitHub integration.

## Normal release

1. Merge feature PRs with changesets into `main`. Vercel builds production-ready
   artifacts, held from `dojo.foo` by the required `Web release tag` check.
2. Changesets maintains the `Version Packages` PR with versions and changelogs.
3. Merge that release PR. The `Release` workflow builds, verifies the package,
   and runs Changesets publication/tagging. Private packages are versioned and
   tagged (`privatePackages.version` and `privatePackages.tag` are both `true`),
   while the CLI, `@dojofoo/course-sdk` and `@dojofoo/roam-plugin` publish to npm.
4. `@dojofoo/web@<version>` must point to the main commit that changed the matching
   version in `apps/web/package.json`. `web-release.yml` verifies this and writes
   the GitHub commit status `dojofoo/web-release-tag` on that exact SHA.
5. Vercel's required Deployment Check reads that status and releases the staged
   build for that commit to `dojo.foo`. No rebuild or GitHub-held Vercel token is
   needed for promotion. The tag exists before production changes.

The web workflow handles external tag pushes and completed `Release` runs.
GitHub suppresses push workflows for tags created with `GITHUB_TOKEN`, so the
`workflow_run` trigger checks the release run's SHA for its matching tag. It
does not authorize an untagged commit, substitute latest main, or re-authorize
an older version on unrelated main pushes. The authorization uses only GitHub's
short-lived `GITHUB_TOKEN` with `statuses: write`.

## Dependency updates

Dependabot opens security and version PRs. Review and merge them like any
other change. On each main push, the release job recreates pending patch
changesets for Dependabot and Renovate commits since the last version bump.
Turbo identifies affected apps and their dependents from workspace manifests
and the pnpm lockfile. Only the CLI, course SDK, Roam plugin and website receive these
automatic notes. If Turbo cannot attribute a lockfile-only fix, all four
receive a patch. Verification stages a preview note in the CI checkout.
Fixture-only and GitHub Actions updates get an empty preview and no release.

The notes exist only in the release checkout. Changesets consumes them when
preparing the version PR. Human-authored upgrades still need a changeset.

## Course SDK

Changesets versions `@dojofoo/course-sdk` independently. Its npm trusted publisher
must authorize this repository’s `release.yml`. Verify the packed SDK from a clean
directory with `pnpm --filter @dojofoo/course-sdk test:package` before publishing.

## Pi Roam plugin

Run `pnpm run version` in the release workflow. It runs Changesets, then keeps
the Roam manifest version and bracketed changelog heading aligned with npm.
The GitHub publisher for `@dojofoo/roam-plugin` needs authorization for the
same repository and `release.yml` workflow as the CLI. Verify the npm scope and
first publication permissions before merging the first plugin release PR.

The Verify workflow runs the cross-host smoke test on Node 24, then validates
the source and packed plugin with the Node version required by Roam. Verify
the released pair in a clean Roam installation using the [plugin guide](../../packages/pi-roam-plugin/README.md).

## Vercel configuration

Project: `tomsiwiks-projects/dojofoo`; production branch: `main`.
`autoAssignCustomDomains` must be `true` **together with** the required check in
[`scripts/vercel/release-check.json`](../../scripts/vercel/release-check.json).
Enabling domain assignment without the check would release untagged main builds.
The check is production-only, blocks `deployment-alias`, and imports the GitHub
status context `dojofoo/web-release-tag`. Its timeout is 30 days; an expired or
failed check must remain blocked, never be force-promoted as a workaround.

Vercel settings are remote state. Verify them after changing this workflow:

```sh
vercel project inspect dojofoo --scope tomsiwiks-projects
vercel api /v2/projects/dojofoo/checks --scope tomsiwiks-projects
```

The JSON file is the expected check configuration; preserve its context, target,
and blocking behavior. Vercel's own integration handles promotion. Do not add a
`VERCEL_TOKEN` dependency to GitHub Actions or restore promote-before-tag logic.

## Verification, retry, and rollback

After npm accepts publication, its publish-time scan can delay installation by
five to fifteen minutes or more. The release job waits for exact npm
versions, runs the installed CLI with `--help` and downloads the published
plugin tarball.
An unavailable version still fails the release check after that bounded wait.
Do not republish or recreate tags to work around a pending registry scan.
See [npm's scan availability notice](https://blog.github.com/changelog/2026-07-28-npm-publish-time-malware-scanning-and-dual-use-metadata/).

Gate workflow changes with `actionlint`, `node --test
scripts/vercel/web-release.test.mjs`, and the repository checks. Hosted proof must
include an untagged build remaining blocked, the tag authorizing only its exact
commit, the live alias pointing to that commit's deployment, and HTTP 200 from
`https://dojo.foo/api/v1/health`. A health response alone does not prove which
commit is live.

For a retry, run `Web release` with its existing `tag` input. It validates the tag
again and is idempotent for already authorized commits. If the deployment check
expired or the build failed, inspect/retry that deployment in Vercel; recreating
tags or authorizing a different commit is not a retry.

Rollback in Vercel to the deployment of the previous web version tag. Keep the
tags immutable. Already authorized tags are not automatically authorized again,
so subsequent main pushes do not undo a rollback. A deliberate re-promotion of
an already authorized release is an operator action in Vercel.

References: [Vercel Deployment Checks](https://vercel.com/docs/deployment-checks)
and [GitHub workflow triggering rules](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow).
