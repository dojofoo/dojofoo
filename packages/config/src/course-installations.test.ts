import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { observeLocalContext, observeWorkspacePath } from "./local-state";
import { assertCourseWorkspace, courseInstallations, findInstalledCourse } from "./course-installations";

const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });

/** A workspace at `root` with `id` installed as its current course */
function workspaceWithCourse(root: string, id: string) {
  const course = join(root, "courses", id);
  mkdirSync(course, { recursive: true });
  writeFileSync(join(root, ".dojorc"), JSON.stringify({ currentDojo: id, currentKata: null, editor: null }));
  writeFileSync(join(course, "dojo.yaml"), `mode: interactive\nname: ${id}\nversion: 1.0.0\ndescription: Learn Dojo\nlessons: intro.json\n`);
  writeFileSync(join(course, "intro.json"), JSON.stringify({ id: "intro", title: "How to run a dojo", steps: [] }));
  return course;
}

it("binds a course to one workspace and releases it when the installation is removed", () => {
  const home = mkdtempSync(join(tmpdir(), "dojo-course-owner-")); roots.push(home);
  const root = join(home, "first");
  const course = workspaceWithCourse(root, "how-to-run-a-dojo");
  const options = { stateHome: home };
  observeWorkspacePath(root, options);
  expect(findInstalledCourse("how-to-run-a-dojo", options)).toMatchObject({ root, title: "How to run a dojo" });
  expect(() => assertCourseWorkspace(join(home, "second"), "how-to-run-a-dojo", options)).toThrow("Remove the existing installation first");
  expect(() => assertCourseWorkspace(root, "how-to-run-a-dojo", options)).not.toThrow();
  rmSync(course, { recursive: true });
  expect(() => assertCourseWorkspace(join(home, "second"), "how-to-run-a-dojo", options)).not.toThrow();
});

it("an evaluation trial's course is not an installation", () => {
  const home = mkdtempSync(join(tmpdir(), "dojo-course-trial-")); roots.push(home);
  const [learner, trial] = [join(home, "learner"), join(home, "trial")];
  for (const root of [learner, trial]) workspaceWithCourse(root, "effect-ts");
  const options = { stateHome: home };
  observeLocalContext(learner, options);
  observeLocalContext(trial, { ...options, kind: "evaluation-trial" });
  expect(courseInstallations("effect-ts", options).map(course => course.root)).toEqual([learner]);
  expect(findInstalledCourse("effect-ts", options).root).toBe(learner);
});
