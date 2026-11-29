import { describe, it, expect } from "vitest";

import { AGENT_ENV_VARS, AGENTS_TABLE, yamlField } from "./agents-table";
import { CLI, execScript } from "./container";

const section = (output: string, name: string) => {
  const m = output.match(new RegExp(`<<<${name}>>>\\n([\\s\\S]*?)\\n?<<<END_${name}>>>`));
  return m?.[1] ?? "";
};

/** Prints a file, or a marker when it is missing, without stopping the script. */
const show = (name: string, command: string) => `echo '<<<${name}>>>'\n${command}\necho '<<<END_${name}>>>'`;
const link = (path: string) => `if [ -L ${path} ]; then readlink ${path}; elif [ -f ${path} ]; then echo '(file)'; else echo '(missing)'; fi`;

describe(`${CLI} install writes the contracted scaffold`, () => {
  it.each(AGENTS_TABLE)(
    "$agent: writes canonical commands, the agent's command links, the skill and settings",
    (row) => {
      const project = `/tmp/setup-${row.agent}`;
      const script = `
unset ${AGENT_ENV_VARS.join(" ")}
${row.envVars.map((v) => `export ${v}=1`).join("\n")}
rm -rf ${project}
mkdir -p ${project} && cd ${project}
echo '{"name":"setup-${row.agent}","private":true,"type":"module"}' > package.json
${CLI} ${row.install}
${show("DOJO_MD", "cat .agents/commands/dojo.md")}
${show("KATA_MD", "cat .agents/commands/kata.md")}
${show("CANONICAL_DOJO", link(".agents/commands/dojo.md"))}
${row.commandsDir ? show("DOJO_LINK", link(`${row.commandsDir}/dojo.md`)) : ""}
${row.commandsDir ? show("KATA_LINK", link(`${row.commandsDir}/kata.md`)) : ""}
${show("SKILL", "test -f .agents/skills/dojofoo/SKILL.md && echo present || echo missing")}
${show("CONFIG", "cat .dojo/config.yaml")}
${show("LEGACY_RC", "test -e .dojorc && echo present || echo absent")}
${show("COURSES", "test -d courses && echo present || echo absent")}
${show("SETTINGS", "for f in .claude/settings.json .opencode/settings.json .codex/settings.json .pi/settings.json .agents/settings.json; do test -f $f && echo $f; done; true")}
${row.settings ? show("SETTINGS_JSON", `cat ${row.settings}`) : ""}
`;
      const { output, exitCode } = execScript(script);
      expect(exitCode, `${CLI} ${row.install} for ${row.agent} failed:\n${output}`).toBe(0);
      expect(output).toContain(row.ready);

      expect(section(output, "DOJO_MD")).toContain("npx dojofoo $ARGUMENTS");
      expect(section(output, "KATA_MD")).toContain("npx dojofoo status");
      expect(section(output, "CANONICAL_DOJO")).toBe("(file)");
      if (row.commandsDir) {
        expect(section(output, "DOJO_LINK")).toBe("../../.agents/commands/dojo.md");
        expect(section(output, "KATA_LINK")).toBe("../../.agents/commands/kata.md");
      }
      expect(section(output, "SKILL")).toBe("present");

      const config = section(output, "CONFIG");
      expect(yamlField(config, "currentDojo") ?? "", config).toBe("");
      expect(yamlField(config, "editor"), config).toBe("code");
      expect(section(output, "LEGACY_RC")).toBe("absent");
      expect(section(output, "COURSES")).toBe("present");

      expect(section(output, "SETTINGS").split("\n").filter(Boolean)).toEqual(row.settings ? [row.settings] : []);
      if (row.settings) {
        expect(JSON.parse(section(output, "SETTINGS_JSON")).permissions?.allow, `${row.agent} settings missing allow list`)
          .toContain("Bash(npx dojofoo *)");
      }
    },
    120_000,
  );

  it("names the --agent flag and configures no agent when none is detected", () => {
    const script = `
unset ${AGENT_ENV_VARS.join(" ")}
rm -rf /tmp/setup-none
mkdir -p /tmp/setup-none && cd /tmp/setup-none
echo '{"name":"setup-none","private":true,"type":"module"}' > package.json
${CLI} install
${show("AGENTS_DIR", "test -e .agents && echo present || echo absent")}
${show("CONFIG", "test -f .dojo/config.yaml && echo present || echo absent")}
`;
    const { output, exitCode } = execScript(script);
    expect(exitCode, output).toBe(0);
    expect(output).toContain("No coding agents selected. Run npx dojofoo install --agent opencode,codex,pi when you're ready.");
    expect(output).not.toContain("Dojo ready");
    expect(section(output, "AGENTS_DIR")).toBe("absent");
    expect(section(output, "CONFIG")).toBe("present");
  }, 120_000);
});
