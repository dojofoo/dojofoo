import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { acquireRemoteDojo } from "../src/source-acquisition";

afterEach(() => { vi.unstubAllEnvs(); });

// The download adapter against a stand-in for GitHub's tarball API and an archive host, through the real giget
it("downloads a GitHub repository's tarball and an archive URL into the staging folder, without installing dependencies", async () => {
  const scratch = mkdtempSync(join(tmpdir(), "dojo-giget-"));
  onTestFinished(() => rmSync(scratch, { recursive: true, force: true }));
  // GitHub's tarball holds the repository under one top-level folder
  const repository = join(scratch, "repository", "example-course-1a2b3c");
  mkdirSync(repository, { recursive: true });
  writeFileSync(join(repository, "dojo.yaml"), "name: course\n");
  writeFileSync(join(repository, "package.json"), JSON.stringify({ name: "course", dependencies: { "left-pad": "1.3.0" } }));
  const tarball = join(scratch, "course.tar.gz");
  execFileSync("tar", ["-czf", tarball, "-C", join(scratch, "repository"), "example-course-1a2b3c"]);
  const requests: string[] = [];
  const server = createServer((request, response) => {
    requests.push(`${request.method} ${request.url}`);
    response.setHeader("content-type", "application/gzip");
    response.end(request.method === "HEAD" ? undefined : readFileSync(tarball));
  });
  await new Promise<void>(accept => server.listen(0, "127.0.0.1", accept));
  onTestFinished(() => new Promise<void>(accept => server.close(() => accept())));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  vi.stubEnv("GIGET_GITHUB_URL", origin);
  vi.stubEnv("GIGET_AUTH", undefined);
  vi.stubEnv("GIGET_REGISTRY", undefined);
  // A cache of its own, so no earlier download answers for this one
  vi.stubEnv("XDG_CACHE_HOME", join(scratch, "cache"));

  for (const [source, type, folder] of [["example/course", "github", "github"], [`${origin}/course.tar.gz`, "url", "url"]] as const) {
    const staging = join(scratch, folder);
    await expect(acquireRemoteDojo(source, type, staging)).resolves.toBe(staging);
    expect(readFileSync(join(staging, "dojo.yaml"), "utf8")).toBe("name: course\n");
    expect(existsSync(join(staging, "node_modules")), `${type} installed dependencies`).toBe(false);
  }
  expect(requests).toContain("GET /repos/example/course/tarball/main");
  expect(requests).toContain("GET /course.tar.gz");
  // Never over files already in the folder
  await expect(acquireRemoteDojo("example/course", "github", join(scratch, "github"))).rejects.toThrow("already exists");
});
