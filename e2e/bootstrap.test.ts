import { describe, it, expect } from "vitest";

import { AGENT_PROMPT } from "../apps/web/src/components/install-prompt";
import { AGENT_ENV_VARS, AGENTS_TABLE, yamlField } from "./agents-table";
import { execScript } from "./container";

const LOCAL_LLMS_BASE = "https://dojofoo.td";
const TEST_PROMPT = AGENT_PROMPT.replace("https://dojo.foo", LOCAL_LLMS_BASE);

// Only agents the container can run headless; each turn is a live model call, so the suite is opt-in
const IN_SCOPE = AGENTS_TABLE.filter((r) => r.headless);

describe.runIf(process.env.DOJO_E2E_AGENTS === "1")("frontpage AGENT_PROMPT bootstraps dojofoo on each agent", () => {
  it.each(IN_SCOPE)(
    "$agent: fetches llms.txt, runs npx dojofoo install and add, leaves .dojo/config.yaml",
    { timeout: 60_000, retry: 1 },
    async (row) => {
      const project = `/tmp/bootstrap-${row.agent}-${Date.now()}`;

      const script = `
unset ${AGENT_ENV_VARS.join(" ")}
${row.envVars.map((v) => `export ${v}=1`).join("\n")}
mkdir -p ${project} && cd ${project}
echo '{"name":"bootstrap-${row.agent}","private":true,"type":"module"}' > package.json
${row.headless!(TEST_PROMPT)} || true
echo '<<<CONFIG>>>'
cat .dojo/config.yaml 2>/dev/null
echo '<<<END_CONFIG>>>'
`;
      const { output, exitCode, timedOut } = execScript(script, { timeoutMs: 55_000 });

      const m = output.match(/<<<CONFIG>>>\n([\s\S]*?)\n?<<<END_CONFIG>>>/);
      const config = m?.[1] ?? "";

      const diag = `exitCode=${exitCode} timedOut=${timedOut}\n`
        + `.dojo/config.yaml:\n${config || "(empty)"}\n`
        + `--- agent output (tail) ---\n${output.slice(-1500)}`;

      expect(config, `agent ${row.agent} never ran npx dojofoo install:\n${diag}`).not.toBe("");
      expect(yamlField(config, "editor"), `.dojo/config.yaml missing editor (npx dojofoo install didn't finish):\n${diag}`)
        .toEqual(expect.any(String));
      expect(yamlField(config, "currentDojo"), `currentDojo is empty (agent ran install but skipped npx dojofoo add):\n${diag}`)
        .toMatch(/.+/);
    },
  );
});
