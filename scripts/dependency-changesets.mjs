// Rebuild pending notes on each main push. Bot branches never need write access.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const targets = ["packages/course-sdk", "packages/pi-roam-plugin", "packages/cli", "apps/web"];
const manifests = ["package.json", ":(glob)apps/*/package.json", ":(glob)packages/*/package.json"];

function note(base, head) {
  const files = git("diff", "--name-only", base, head, "--", "pnpm-lock.yaml", ...manifests);
  if (!files) return;
  const range = "--filter=...[" + base + "..." + head + "]";
  const result = execFileSync("pnpm", ["exec", "turbo", "ls", range, "--output=json"]);
  const affected = JSON.parse(result).packages.items;
  // A transitive lockfile fix can have no workspace attributed by Turbo.
  const unknown = files === "pnpm-lock.yaml" && !affected.length;
  const releases = targets.filter(dir => unknown || affected.some(pkg => pkg.path === dir))
    .map(dir => JSON.stringify(JSON.parse(readFileSync(dir + "/package.json", "utf8")).name) + ": patch");
  if (!releases.length) return;
  const id = git("rev-parse", "--short=12", head);
  const file = ".changeset/dependencies-" + id + ".md";
  writeFileSync(file,
    "---\n" + releases.join("\n") + "\n---\n\nUpdate dependencies from " + id + ".\n");
  return file;
}

if (process.argv.includes("--preview")) {
  const file = note("origin/main", "HEAD");
  const empty = ".changeset/dependency-preview.md";
  if (!file) writeFileSync(empty, "---\n---\n");
  // Changesets status compares tracked files. This index belongs to the CI runner.
  git("add", "--", file ?? empty);
} else {
  // Stop at the version commit itself, before Changesets has pushed its tags.
  const base = git("log", "-1", "--first-parent", "--format=%H", "--diff-filter=M",
    "-G", '^  "version":', "--", ...targets.map(dir => dir + "/package.json"));
  const commits = git("log", "--first-parent", "--format=%H", "--extended-regexp",
    "--author=^(dependabot|renovate)\\[bot\\] <", base + "..HEAD", "--", "pnpm-lock.yaml", ...manifests);
  for (const sha of commits.split("\n").filter(Boolean)) note(sha + "^", sha);
}
