// Changesets versions package.json. Roam also reads the manifest and bracketed release headings.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import pkg from "./package.json" with { type: "json" };
import manifest from "./plugin.json" with { type: "json" };

const { version } = pkg;
const changelog = join(import.meta.dirname, "CHANGELOG.md");
const notes = readFileSync(changelog, "utf8").replace(`\n## ${version}\n`, `\n## [${version}]\n`);
if (!notes.includes(`\n## [${version}]\n`)) throw new Error(`Missing Roam release notes for ${version}`);
writeFileSync(changelog, notes);
writeFileSync(join(import.meta.dirname, "plugin.json"), JSON.stringify({ ...manifest, version }, null, 2) + "\n");
