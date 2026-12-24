import { describe, expect, it } from "vitest";
import type { Course } from "../src/app";
import { GitHubCourseRegistrar } from "../src/github-registrar";

// The marketplace's stored snapshots, by course id
function memoryStore(...ids: string[]) {
  const courses = new Map<string, Course>(ids.map((id) => [id, { id } as Course]));
  return {
    courses,
    store: {
      remove: async (id: string) => { courses.delete(id); },
      upsert: async (course: Course) => { courses.set(course.id, course); },
    },
  };
}

/**
 * A stand-in for GitHub's REST API and raw files, serving one repository as asked for by `repository`: its metadata, its
 * default branch at one commit, that commit's tree and the commit's files. A branch's raw files are an earlier commit's
 * cached copies, as GitHub's CDN can serve them; only the commit's own are current.
 */
function github(repository: string, files: Record<string, string>, metadata: { private?: boolean; full_name?: string; pushed_at?: string } = {}) {
  const api = `https://api.github.com/repos/${repository}`;
  const raw = `https://raw.githubusercontent.com/${repository}/`;
  return async (input: string | URL | Request) => {
    const url = String(input);
    if (url === api) return Response.json({ private: false, full_name: repository, default_branch: "main", ...metadata });
    if (url === `${api}/branches/main`) return Response.json({ commit: { sha: "commit-sha", commit: { tree: { sha: "tree-sha" } } } });
    if (url === `${api}/git/trees/tree-sha?recursive=1`) {
      return Response.json({ sha: "tree-sha", tree: Object.entries(files).map(([path, contents]) => ({ path, type: "blob", size: contents.length })) });
    }
    if (url.startsWith(`${raw}main/`)) return new Response("an earlier commit's copy");
    const path = url.startsWith(`${raw}commit-sha/`) ? url.slice(`${raw}commit-sha/`.length) : undefined;
    return path !== undefined && path in files ? new Response(files[path]) : new Response("missing", { status: 404 });
  };
}

const katasManifest = (fields: Record<string, unknown> = {}) => JSON.stringify({
  name: "@acme/starter",
  version: "0.0.1",
  description: "Starter dojo.",
  test: "true",
  katas: [{ template: "katas/001/solution.ts" }],
  ...fields,
});

describe("GitHubCourseRegistrar", () => {
  it("validates a public repository's manifest and stores a snapshot of the commit's course files", async () => {
    const manifest = katasManifest({
      name: "@acme/typescript-basics",
      description: "Learn TypeScript basics.",
      author: "Ada Lovelace",
      language: "TypeScript",
      framework: "Effect",
      tags: ["Values"],
      test: "npx vitest run {template}",
      katas: [{ name: "001-values", template: "katas/001-values/solution.ts", tags: ["Values"] }],
    });
    const { store, courses } = memoryStore();
    const registrar = new GitHubCourseRegistrar({
      fetch: github("acme/typescript-basics", {
        "dojo.json": manifest,
        "DOJO.md": "# TypeScript Basics",
        "katas/001-values/KATA.md": "# Values",
        "prepare.sh": "#!/bin/sh\n",
        "mise-tasks/setup": "#!/bin/sh\n",
        // Not course material
        "scripts/release.sh": "#!/bin/sh\n",
      }, { pushed_at: "2026-08-11T10:00:00.000Z" }),
      store,
    });

    const registered = await registrar.register({ type: "github", repository: "acme/typescript-basics", integrity: "sha256-client-archive" });

    expect(registered).toMatchObject({
      id: "acme/typescript-basics",
      source: "acme",
      slug: "typescript-basics",
      name: "TypeScript Basics",
      publishedAt: "2026-08-11T10:00:00.000Z",
      sourceType: "github",
      installUrl: "acme/typescript-basics",
      author: "Ada Lovelace",
      language: "TypeScript",
      framework: "Effect",
      tags: ["Values"],
      katas: ["001-values"],
      hash: "tree-sha",
    });
    // The snapshot holds the commit's files, which the hash names
    expect(registered?.files).toEqual([
      { path: "DOJO.md", contents: "# TypeScript Basics" },
      { path: "dojo.json", contents: manifest },
      { path: "katas/001-values/KATA.md", contents: "# Values" },
      { path: "mise-tasks/setup", contents: "#!/bin/sh\n" },
      { path: "prepare.sh", contents: "#!/bin/sh\n" },
    ]);
    expect([...courses.values()]).toEqual([registered]);
  });

  it("registers a YAML-authored interactive course with its MDX and artifacts", async () => {
    const files = {
      "dojo.yaml": "name: '@acme/learn-python'\nversion: 1.0.0\ndescription: Learn Python interactively.\nmode: interactive\nlessons: lessons",
      "lessons/install/lesson.json": JSON.stringify({ id: "install", title: "Install", steps: [] }),
      "content/install.mdx": "# Install Python",
      "assets/python.svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" />",
      "components/check.html": "<!doctype html><title>Check</title>",
      "mise.toml": "[tools]\npython = \"3.13\"",
    };
    const { store, courses } = memoryStore();

    const registered = await new GitHubCourseRegistrar({ fetch: github("acme/learn-python", files), store })
      .register({ type: "github", repository: "acme/learn-python" });

    expect(registered).toMatchObject({ mode: "interactive", katas: [], hash: "tree-sha" });
    expect(registered?.files?.map(({ path }) => path)).toEqual(Object.keys(files).sort());
    expect([...courses.values()]).toEqual([registered]);
  });

  it("counts chapter lessons, keeps the title and binds artwork to the registered revision", async () => {
    const files = {
      "dojo.json": JSON.stringify({
        name: "test-course", title: "Test course", version: "1.0.0", description: "An interactive course.",
        mode: "interactive", lessons: "chapters", appearance: { color: "#123", foreground: "#ffeedd", shader: "waves" },
      }),
      "index.mdx": "---\ncredit:\n  icon: assets/icon.png\n---",
      "assets/icon.png": "logo",
      "chapters/first/index.mdx": "# Chapter",
      "chapters/first/lessons/intro/index.mdx": "# Introduction",
      "chapters/first/lessons/main/index.mdx": "# Exercise",
    };
    const { store } = memoryStore();
    const course = await new GitHubCourseRegistrar({ fetch: github("acme/test-course", files), store })
      .register({ type: "github", repository: "acme/test-course" });
    expect(course).toMatchObject({
      name: "Test course", kataCount: 2, installUrl: "acme/test-course",
      appearance: { color: "#123", foreground: "#ffeedd", shader: "waves", icon: "https://raw.githubusercontent.com/acme/test-course/commit-sha/assets/icon.png" },
    });
  });

  it("canonicalizes a renamed GitHub repository and removes its stale alias", async () => {
    const { store, courses } = memoryStore("acme/starter");

    const registered = await new GitHubCourseRegistrar({
      fetch: github("acme/starter", { "dojo.json": katasManifest({ name: "@acme/starter-kata" }) }, { full_name: "acme/starter-kata" }),
      store,
    }).register({ type: "github", repository: "acme/starter" });

    expect(registered).toMatchObject({ id: "acme/starter-kata", repository: "acme/starter-kata", installUrl: "acme/starter-kata" });
    expect([...courses.entries()]).toEqual([["acme/starter-kata", registered]]);
  });

  it.each([
    ["a private repository", {}, { private: true }, []],
    // Facet tags that repeat the language or framework make the manifest invalid
    ["an invalid dojo manifest", { "dojo.json": katasManifest({ language: "TypeScript", framework: "Effect", tags: ["effect"] }) }, {}, []],
    // An author takes a listed course out of the marketplace, by either spelling
    ["a manifest marked private, removing the listed course", { "dojo.json": katasManifest({ private: true }) }, {}, ["acme/starter"]],
    ["the older marketplace: false, removing the listed course", { "dojo.json": katasManifest({ marketplace: false }) }, {}, ["acme/starter"]],
  ])("registers nothing for %s", async (_case, files: Record<string, string>, metadata, listed: string[]) => {
    const { store, courses } = memoryStore(...listed);

    const registered = await new GitHubCourseRegistrar({ fetch: github("acme/starter", files, metadata), store })
      .register({ type: "github", repository: "acme/starter" });

    expect(registered).toBeNull();
    expect(courses.size).toBe(0);
  });
});
