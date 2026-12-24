import { execFileSync } from "node:child_process";
import { copyFileSync, globSync, lstatSync, mkdirSync, realpathSync } from "node:fs";
import { resolve, sep } from "node:path";
import { publications } from "../../../courses/catalog";

/** Ship only the files each public course declares. Keep one root folder for the CLI's archive extractor. */
export function courseDownloads(app: string) {
  const output = resolve(app, "public/downloads");
  const root = resolve(app, "../../courses");
  mkdirSync(output, { recursive: true });
  for (const { name, publication } of publications) {
    if (!/^[a-z0-9-]+$/.test(name) || lstatSync(resolve(root, name)).isSymbolicLink()) throw new Error("Invalid course folder");
    const cwd = realpathSync(resolve(root, name));
    const files = globSync(publication.files, { cwd }).sort();
    if (!files.includes("dojo.json") || !files.includes(publication.icon)
      || files.some(file => !realpathSync(resolve(cwd, file)).startsWith(cwd + sep) || !lstatSync(resolve(cwd, file)).isFile())) {
      throw new Error(`Invalid publication files for ${name}`);
    }
    if (files.filter(file => /\/lessons\/[^/]+\/index\.mdx$/.test(file)).length !== publication.lessons) {
      throw new Error(`Update ${name}'s published lesson count`);
    }
    copyFileSync(resolve(cwd, publication.icon), resolve(output, `${name}.png`));
    execFileSync("tar", ["-czf", resolve(output, `${name}.tgz`), ...files.map(file => `${name}/${file}`)], {
      cwd: root, env: { ...process.env, COPYFILE_DISABLE: "1" },
    });
  }
}
