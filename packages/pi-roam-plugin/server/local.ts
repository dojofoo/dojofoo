import { createCourseClient } from "../dist/client.ts";
import kyoshi from "../dist/kyoshi.ts";
import { execFile } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { pluginFile } from "@earendil-works/chord/plugins";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { invalid } from "@earendil-works/pi-roam/v1";

const home = process.env.DOJOFOO_HOME || join(homedir(), ".dojofoo");
function localServer() {
  try {
    const { url, pid } = JSON.parse(readFileSync(join(home, "ui.lock"), "utf8"));
    const origin = typeof url === "string" && /^http:\/\/127\.0\.0\.1:\d+$/.test(url) ? new URL(url).origin : undefined;
    return { origin, pid };
  } catch { /* No local UI running. */ }
}
export const localOrigin = () => localServer()?.origin;

async function connected(origin: string) {
  if (localOrigin() !== origin) return false;
  try {
    const response = await fetch(origin + "/api/health", { redirect: "error", signal: AbortSignal.timeout(1500) });
    const health = await response.json();
    return response.ok && health.ok && health.courseHost === 1;
  } catch { return false; }
}

async function startLocal(origin: string) {
  // The CLI can replace an existing daemon when builds differ. An unresponsive
  // or incompatible installation may still have a learner using it.
  const pid = localServer()?.pid;
  if (Number.isSafeInteger(pid) && pid > 0) {
    let active = true;
    try { process.kill(pid, 0); }
    catch (error) { active = (error as NodeJS.ErrnoException).code !== "ESRCH"; }
    if (active) throw invalid("args", "Dojo is already running. Wait for it to respond or restart it with a compatible version.");
  }
  // No executable, path, source or command line comes from the page.
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const entry = process.env.DOJO_CLI || pluginFile("node_modules/dojofoo/dist/index.js");
  try {
    await promisify(execFile)(process.execPath, [entry, "ui", "--no-open", "--background", "--no-portless", "--port", new URL(origin).port], {
      cwd: home, env: { ...process.env, HOST: "127.0.0.1" }, timeout: 10000,
    });
  } catch {
    if (await connected(origin)) return origin;
    throw invalid("args", "Dojo failed to start. Check the plugin installation and port " + new URL(origin).port + ".");
  }
  for (let attempt = 0; attempt < 30; attempt++) {
    await delay(200);
    if (await connected(origin)) return origin;
  }
  throw invalid("args", "Could not start Dojo. Check the CLI and the local UI port.");
}

// The server and its CSP stay on the same origin for the lifetime of the facet.
export type LocalDojo = ReturnType<typeof localDojo>;
export function localDojo() {
  const origin = localOrigin() ?? "http://127.0.0.1:4567";
  let starting: Promise<string> | undefined;

  async function open({ start }: { start: boolean }) {
    if (await connected(origin)) return origin;
    if (!start) return "";
    const current = localOrigin();
    if (current && current !== origin) throw invalid("args", "Restart Pi Roam to use the new Dojo port.");
    return starting ??= startLocal(origin).finally(() => { starting = undefined; });
  }
  return { origin, open, ...createCourseClient({ origin, current: () => localOrigin() === origin, invalid: message => invalid("args", message), kyoshi }) };
}
