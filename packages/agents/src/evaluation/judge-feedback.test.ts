import { expect, it } from "vitest";
import { criterionIds, judgePrompt, judgeSchema } from "./judges";
import { learnerPrompt } from "./learner";
import { fixtureGeneratorInstructions, scriptedLearner, solutionBoundary, teachingJudgePrompt, verdictRules } from "./prompts";
import { chainJudgePrompt } from "./prompts/suites";

// These tests pin structure, not semantic calibration or teaching quality:
// one definition per criterion, shared by every judge, with no unfilled slots.
for (const [name, buildPrompt] of [["material", judgePrompt], ["teaching", teachingJudgePrompt], ["authoring chain", chainJudgePrompt]] as const) {
  it(`${name} judge renders each verdict criterion once, the shared boundary and verdict rules`, () => {
    const prompt = buildPrompt({ "SENSEI.md": "{{not-a-slot}}" }, judgeSchema);
    const instructions = prompt.replace(/EVIDENCE:[\s\S]*$/u, "");
    expect(instructions.match(/^## [a-z][a-z-]*$/gmu)).toEqual(criterionIds.map(id => `## ${id}`));
    expect(prompt).toContain(solutionBoundary);
    expect(prompt).toContain(verdictRules);
    expect(prompt).toContain(JSON.stringify(judgeSchema));
    // Evidence is inserted verbatim and never re-rendered as a template.
    expect(prompt).toContain("{{not-a-slot}}");
    expect(instructions).not.toMatch(/\{\{/u);
  });
}

it("gives the learner, the fixture generator and the scripted learner text without unfilled slots", () => {
  const stages = ["uncertainty", "unfamiliar-terminology", "frustration", "independence"] as const;
  for (const text of [fixtureGeneratorInstructions, learnerPrompt({ dialogue: [], source: "" }).instructions, ...stages.map(scriptedLearner)]) {
    expect(text).not.toMatch(/\{\{/u);
  }
});
