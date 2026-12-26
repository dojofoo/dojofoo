import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";

test("an independent author can type-check a view and validate the documented lesson", t => {
  const cwd = mkdtempSync(join(tmpdir(), "course-author-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const put = (file, source) => {
    const path = join(cwd, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, source);
  };
  execFileSync("pnpm", ["pack", "--pack-destination", cwd]);
  const [filename] = readdirSync(cwd).filter(file => file.endsWith(".tgz"));
  put("package.json", '{"private":true,"type":"module"}');
  execFileSync("npm", ["install", "--no-audit", "--no-fund", "--ignore-scripts", join(cwd, filename)], { cwd });
  const guide = readFileSync(join(cwd, "node_modules/@dojofoo/course-sdk/README.md"), "utf8");
  const [lesson, check, view] = [...guide.matchAll(/^```(?:js|mdx)\n([\s\S]*?)^```/gm)].map(match => match[1]);
  put("index.mdx", "---\nid: demo\ntitle: Demo\n---\n# Demo");
  put("chapters/first/index.mdx", "---\nid: first\ntitle: First\n---\n# First");
  const path = "chapters/first/lessons/double/";
  put(path + "index.mdx", lesson);
  put(path + "double.mjs", "export const double = n => 2 * n");
  put(path + "double.test.mjs", 'throw Error("Validation must never execute course files")');
  put("views/HintView.js", view);
  put("check.js", check);
  execFileSync("tsc", ["--allowJs", "--checkJs", "--strict", "--noEmit", "--module", "nodenext",
    "--target", "es2022", "check.js", "views/HintView.js"], { cwd, stdio: "inherit" });
  assert.match(execFileSync(process.execPath, ["check.js"], { cwd, encoding: "utf8" }), /Demo.*First/);
});
