import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

/** A tag authorizes only the main commit that changed the matching web version. */
export function webRelease(cwd, ref) {
  const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const explicitTag = /^@dojofoo\/web@\d+\.\d+\.\d+$/u.test(ref ?? "");
  if (!explicitTag && !/^[0-9a-f]{40}$/u.test(ref ?? "")) throw new Error("Expected a web release tag or commit SHA");
  const sha = git("rev-parse", `${ref}^{commit}`);
  const version = JSON.parse(git("show", `${sha}:apps/web/package.json`)).version;
  const tag = `@dojofoo/web@${version}`;
  if (explicitTag && ref !== tag) throw new Error(`${ref} does not match web version ${version}`);
  try { git("show-ref", "--verify", `refs/tags/${tag}`); } catch { return null; }
  if (git("rev-parse", `${tag}^{commit}`) !== sha) return null;
  try { git("merge-base", "--is-ancestor", sha, "origin/main"); } catch { throw new Error(`${tag} is not on main`); }
  if (git("log", "-1", "--format=%H", "-G", '"version"', sha, "--", "apps/web/package.json") !== sha) {
    throw new Error(`${tag} must point to its version commit`);
  }
  return { tag, sha };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(webRelease(process.cwd(), process.argv[2])));
}
