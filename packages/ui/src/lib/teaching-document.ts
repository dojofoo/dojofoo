import type { KeyedTokensInfo } from "@shikijs/magic-move/types";
import type { CourseNode } from "@dojofoo/components/server";

/** The reader and Sensei see the same introduction before the activity opens. */
export const introductionMaterial = (document: CourseNode[]) => document.filter(node =>
  node.kind === "markdown" || node.name === "Course.Overview" || node.name === "Evals");

export const teachingDocumentKey = (source: string, basePath: string | null) => JSON.stringify([basePath, source]);

export type TeachingBlock =
  | { type: "html"; html: string }
  | { type: "diagram"; source: string }
  | { type: "code-steps"; steps: KeyedTokensInfo[] };
