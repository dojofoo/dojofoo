import { describe, expect, it } from "vitest";
import { ciscoFindings, verdict } from "../src/course-audit";

// The seam with Cisco's skill-scanner: scripts/audit-courses.ts runs it as a child process and stores what these turn its
// JSON report into. The routes serve stored audits; the scanner itself never runs in the API.
describe("Cisco skill-scanner results", () => {
  it("keeps its findings, without the informational ones", () => {
    const findings = ciscoFindings({
      findings: [
        { rule_id: "MANIFEST_MISSING_LICENSE", severity: "INFO", title: "Skill does not specify a license", file_path: "SKILL.md", line_number: null },
        { rule_id: "YARA_prompt_injection_generic", severity: "CRITICAL", title: "PROMPT INJECTION detected by YARA", description: "Generic prompt injection patterns: ignore all previous instructions", file_path: "katas/001/SENSEI.md", line_number: 3 },
        { rule_id: "SUPPLY_CHAIN_UNPINNED_DEPENDENCY", severity: "LOW", title: "Unpinned dependency", file_path: "package.json", line_number: 31 },
        { rule_id: "EXCESSIVE_FILE_COUNT", severity: "LOW", title: "Skill package contains many files", file_path: "." },
      ],
    });

    expect(findings).toEqual([
      { rule: "YARA_prompt_injection_generic", riskLevel: "CRITICAL", message: "PROMPT INJECTION detected by YARA: Generic prompt injection patterns: ignore all previous instructions", path: "katas/001/SENSEI.md", line: 3 },
      { rule: "SUPPLY_CHAIN_UNPINNED_DEPENDENCY", riskLevel: "LOW", message: "Unpinned dependency", path: "package.json", line: 31 },
      { rule: "EXCESSIVE_FILE_COUNT", riskLevel: "LOW", message: "Skill package contains many files" },
    ]);
    // The script stores the verdict beside them: a CRITICAL finding fails, LOW ones pass
    expect(verdict(findings).status).toBe("fail");
    expect(verdict(findings.slice(1)).status).toBe("pass");
  });

  it("counts eval only where the code calls it, not a method of that name", () => {
    const evalFinding = (snippet: string) => ({ rule_id: "COMMAND_INJECTION_EVAL", severity: "CRITICAL", title: "Dangerous code execution", file_path: "katas/001/solution.py", line_number: 3, snippet });

    expect(ciscoFindings({ findings: [evalFinding("    model.eval()"), evalFinding("teacher.eval(); student.train()")] })).toEqual([]);
    expect(ciscoFindings({ findings: [evalFinding("result = eval(user_input)"), evalFinding("model.eval(); exec(code)")] })).toHaveLength(2);
  });
});
