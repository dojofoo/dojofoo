import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import { webRelease } from "./web-release.mjs";

const roots = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });
function repository() {
  const root = mkdtempSync(join(tmpdir(), "dojo-web-release-"));
  roots.push(root);
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  git("init", "-b", "main");
  git("config", "user.name", "Release fixture");
  git("config", "user.email", "release@example.invalid");
  mkdirSync(join(root, "apps/web"), { recursive: true });
  writeFileSync(join(root, "apps/web/package.json"), JSON.stringify({ version: "0.0.1" }));
  git("add", ".");
  git("commit", "-m", "Version Packages");
  const sha = git("rev-parse", "HEAD");
  const syncMain = () => git("update-ref", "refs/remotes/origin/main", git("rev-parse", "HEAD"));
  syncMain();
  return { root, git, sha, syncMain };
}

test("only a matching web release tag authorizes the version commit, including annotated tags", () => {
  const { root, git, sha } = repository();
  assert.equal(webRelease(root, sha), null);
  git("tag", "-a", "@dojofoo/web@0.0.1", "-m", "Release");
  assert.deepEqual(webRelease(root, sha), { tag: "@dojofoo/web@0.0.1", sha });
  assert.deepEqual(webRelease(root, "@dojofoo/web@0.0.1"), { tag: "@dojofoo/web@0.0.1", sha });
});

test("later main pushes do not authorize an older release again", () => {
  const { root, git, syncMain } = repository();
  git("tag", "@dojofoo/web@0.0.1");
  git("commit", "--allow-empty", "-m", "Feature after the release");
  syncMain();
  assert.equal(webRelease(root, git("rev-parse", "HEAD")), null);
});

test("rejects version mismatches, tags on non-version commits, and commits outside main", () => {
  const { root, git, sha, syncMain } = repository();
  git("tag", "@dojofoo/web@0.0.2");
  assert.throws(() => webRelease(root, "@dojofoo/web@0.0.2"), /version/);
  git("commit", "--allow-empty", "-m", "Unrelated change");
  syncMain();
  git("tag", "@dojofoo/web@0.0.1");
  assert.throws(() => webRelease(root, "@dojofoo/web@0.0.1"), /version commit/);
  git("checkout", "-b", "unmerged", sha);
  writeFileSync(join(root, "apps/web/package.json"), JSON.stringify({ version: "0.0.3" }));
  git("commit", "-am", "Unmerged version");
  git("tag", "@dojofoo/web@0.0.3");
  assert.throws(() => webRelease(root, "@dojofoo/web@0.0.3"), /main/);
  assert.throws(() => webRelease(root, "main"), /tag or commit/);
});
