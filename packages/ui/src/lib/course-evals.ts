// Keep learner and authoring evaluations behind the same build switch.
export const courseEvalsEnabled = import.meta.env?.VITE_DOJO_EVALS === "true";
