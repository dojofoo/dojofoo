import { describe, it, expect } from "vitest";

import { yamlField } from "./agents-table";
import { CLI, execScript } from "./container";

const FIXTURE = "/workspace/e2e/fixtures/effect-ts";

interface AddCase {
  name: string;
  prep: string;
  expectOutput: string[];
}

const ADDED = ['Dojo "effect-ts" added.', "Location:  courses/effect-ts", "Active:    effect-ts"];

const CASES: AddCase[] = [
  {
    name: "installs a local dojo from a path source",
    prep: `${CLI} add ${FIXTURE}`,
    expectOutput: ADDED,
  },
  {
    name: "rejects re-adding an existing dojo without --force",
    prep:
      `${CLI} add ${FIXTURE} >/dev/null 2>&1\n` +
      `if ${CLI} add ${FIXTURE}; then echo 'expected non-zero'; exit 1; fi`,
    expectOutput: [
      'Dojo "effect-ts" is already installed in this project.',
      "Update:   npx dojofoo update effect-ts",
      "Remove:   npx dojofoo remove effect-ts",
    ],
  },
  {
    name: "--force replaces an existing dojo",
    prep:
      `${CLI} add ${FIXTURE} >/dev/null 2>&1\n` +
      `${CLI} add ${FIXTURE} --force`,
    expectOutput: ADDED,
  },
];

describe(`${CLI} add (per scenario)`, () => {
  it.each(CASES)("$name", (c) => {
    const dir = `/tmp/add-${c.name.replace(/[^a-z0-9]+/gi, "-")}`;
    const script = `
export CLAUDECODE=1
# A course is installed in one workspace per machine, so each scenario gets its own dojofoo home
export DOJOFOO_HOME=${dir}-home
rm -rf ${dir} ${dir}-home
mkdir -p ${dir} && cd ${dir}
echo '{"name":"add","private":true,"type":"module"}' > package.json
${CLI} install >/dev/null 2>&1
${c.prep}
echo '<<<CONFIG>>>'
cat .dojo/config.yaml 2>/dev/null
echo '<<<END_CONFIG>>>'
echo '<<<DOJO_JSON>>>'
cat courses/effect-ts/dojo.json 2>/dev/null
echo '<<<END_DOJO_JSON>>>'
echo '<<<LEGACY>>>'
for f in .dojorc .dojos; do test -e $f && echo $f; done; true
echo '<<<END_LEGACY>>>'
`;
    const { output, exitCode } = execScript(script);
    expect(exitCode, `script exited non-zero:\n${output}`).toBe(0);

    for (const line of c.expectOutput) expect(output).toContain(line);

    const section = (name: string) => {
      const m = output.match(new RegExp(`<<<${name}>>>\\n([\\s\\S]*?)\\n?<<<END_${name}>>>`));
      return m?.[1] ?? "";
    };

    const config = section("CONFIG");
    expect(yamlField(config, "currentDojo"), `.dojo/config.yaml currentDojo not set:\n${config}`).toBe("effect-ts");
    expect(yamlField(config, "currentKata"), `.dojo/config.yaml currentKata not set:\n${config}`).toBe("001");

    const manifest = JSON.parse(section("DOJO_JSON"));
    expect(manifest.name).toBe("@dojofoo/effect-ts");
    expect(section("LEGACY")).toBe("");
  }, 120_000);
});
