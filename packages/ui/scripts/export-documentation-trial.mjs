import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const path = process.argv[2];
if (!path) throw new Error("Usage: node --env-file=/path/to/.env scripts/export-documentation-trial.mjs /path/to/trial.json");
const ui = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const requireCli = createRequire(resolve(ui, "../cli/package.json"));
const { createJiti } = requireCli("jiti");
const { exportSlideTrial, exportCourseRun } = await createJiti(import.meta.url).import(join(ui, "src/server/interactive/telemetry.ts"));
const trial = JSON.parse(await readFile(path, "utf8"));
const result = trial.structure?.state ? await exportCourseRun(trial.structure.state) : await exportSlideTrial(trial);
await writeFile(join(dirname(path), "langfuse.json"), `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify(result, null, 2));
