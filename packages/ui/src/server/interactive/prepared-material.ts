import type { CourseNode, CourseSection } from "@dojofoo/components/server";
import { compileTeachingDocument } from "../teaching-markdown";
import { teachingDocumentKey, type TeachingBlock } from "../../lib/teaching-document";
import type { InteractiveSnapshot } from "./service";

type Material = Record<string, TeachingBlock[]>;
type Preparation = { status: "preparing"; task: Promise<Material> } | { status: "ready"; material: Material };
const prepared = new Map<string, Preparation>();

/** Prepare once per authored revision and asset context. Failed preparations are
 * retryable; navigation receives ready blocks instead of starting preview RPCs. */
export async function prepareCourseSnapshot(snapshot: InteractiveSnapshot, workspace: string): Promise<InteractiveSnapshot> {
  if (!snapshot.structure) return { ...snapshot, workspaceId: workspace };
  const key = JSON.stringify([workspace, snapshot.dojo, snapshot.structure.course.revision]);
  let entry = prepared.get(key);
  if (!entry) {
    const sources = new Map<string, { source: string; basePath: string | null }>();
    const visit = (section: CourseSection) => {
      const basePath = section.source.includes("/") ? section.source.slice(0, section.source.lastIndexOf("/")) : "";
      const nodes = (items: CourseNode[]) => {
        for (const node of items) {
          if (node.kind === "markdown") sources.set(teachingDocumentKey(node.value, basePath), { source: node.value, basePath });
          else nodes(node.children);
        }
      };
      nodes(section.document);
      section.children.forEach(visit);
    };
    visit(snapshot.structure.course);
    if (snapshot.structure.course.practice?.template) visit(snapshot.structure.course.practice.template);
    const task = Promise.all([...sources].map(async ([id, content]) => [id, await compileTeachingDocument(content.source,
      { basePath: content.basePath, workspaceId: workspace, courseId: snapshot.dojo })] as const)).then(entries => Object.fromEntries(entries));
    entry = { status: "preparing", task };
    if (prepared.size >= 16) prepared.delete(prepared.keys().next().value!);
    prepared.set(key, entry);
    try {
      const material = await task;
      if (prepared.get(key) === entry) prepared.set(key, { status: "ready", material });
    } catch (error) {
      if (prepared.get(key) === entry) prepared.delete(key);
      throw error;
    }
  }
  const material = entry.status === "ready" ? entry.material : await entry.task;
  return { ...snapshot, workspaceId: workspace, preparedMarkdown: material };
}
