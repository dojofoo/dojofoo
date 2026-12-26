import { execFile } from "node:child_process";
import { realpathSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { promisify } from "node:util";

const execute = promisify(execFile);
export const starterCourseIds = ["create-your-own-dojo", "how-to-use-dojofoo", "touch-typing"] as const;

/** Installation belongs to the existing CLI, including duplicate and file policies. */
export async function installStarter(root: string, courseId: string, agents: readonly string[] = []): Promise<void> {
  if (!starterCourseIds.some(id => id === courseId)) throw new Error("Unknown starter course.");
  await runCli(root, cli => {
    const source = courseId === "touch-typing" ? ["dojofoo/touch-typing"] : [resolve(dirname(realpathSync(cli)), "starters", courseId), "--master"];
    return ["add", ...source, ...(agents.length ? ["--agent", agents.join(",")] : [])];
  });
}

export function updateCourse(root: string, courseId: string) {
  return runCli(root, () => ["update", courseId]);
}

export function uninstallCourse(root: string, courseId: string) {
  return runCli(root, () => ["remove", courseId]);
}

async function runCli(root: string, args: (cli: string) => string[]) {
  const cli = process.env.DOJO_CLI;
  if (!cli) throw new Error("Start the app with dojofoo ui to manage courses.");
  try {
    await execute(process.execPath, [cli, ...args(cli)], {
      cwd: root,
      env: { ...process.env, DOJO_PROJECT_ROOT: root },
      timeout: 60_000,
    });
  } catch (error) {
    const stderr = error && typeof error === "object" && "stderr" in error ? String(error.stderr).trim() : "";
    throw new Error(stderr || "The course command failed.");
  }
}
