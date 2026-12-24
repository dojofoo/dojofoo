import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import { lessonScopeHash } from "@dojofoo/agents/evaluation/material";

/** Restore captured course files into a caller-owned temporary directory. */
export async function restoreMaterial(root: string, files: Record<string, string>) {
  const base = resolve(root);
  const entries = Object.entries(files).map(([path, content]) => {
    const target = resolve(base, path);
    if (!target.startsWith(`${base}${sep}`)) throw new Error(`Snapshot path escapes the replay: ${path}`);
    return { target, content };
  });
  for (const { target, content } of entries) {
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content);
  }
}

/** Compare lesson-scoped snapshots. Adding curriculum entries does not change
 * an accepted lesson; changing its entry or any shared guidance/setup does. */
export function preservesAcceptedMaterial(previous: Record<string, string>, current: Record<string, string>, lessonIds: string[]): boolean {
  return lessonScopeHash(previous, lessonIds) === lessonScopeHash(current, lessonIds);
}
