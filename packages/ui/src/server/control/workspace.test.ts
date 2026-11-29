import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { observeWorkspacePath } from "@dojofoo/config/local-state";
import { resolveRequestWorkspace } from "./workspace";

const roots: string[] = [];
describe("configured workspace root", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
  });

  it("uses the explicit course root instead of the UI server working directory", () => {
    const root = resolve("/tmp", "dojo authoring regression");
    vi.stubEnv("DOJO_PROJECT_ROOT", root);
    expect(resolveRequestWorkspace(new Request("http://localhost/api/authoring/workspace"))).toBe(root);
  });

  it("does not fall back to the configured root when the requested workspace is no longer available", () => {
    const configured = mkdtempSync(join(tmpdir(), "dojo-configured-workspace-"));
    const requested = mkdtempSync(join(tmpdir(), "dojo-requested-workspace-"));
    const stateHome = mkdtempSync(join(tmpdir(), "dojo-workspace-home-"));
    roots.push(configured, requested, stateHome);
    writeFileSync(resolve(configured, "dojo.yaml"), "name: configured\n");
    writeFileSync(resolve(requested, "dojo.yaml"), "name: requested\n");
    vi.stubEnv("DOJO_PROJECT_ROOT", configured);
    const workspaceId = observeWorkspacePath(requested, { stateHome });
    const request = () => new Request(`http://localhost/api/authoring/workspace?workspace=${workspaceId}`);
    expect(resolveRequestWorkspace(request(), { stateHome })).toBe(requested);
    rmSync(resolve(requested, "dojo.yaml"));
    expect(() => resolveRequestWorkspace(request(), { stateHome })).toThrow("The selected dojo workspace is no longer available.");
  });
});
