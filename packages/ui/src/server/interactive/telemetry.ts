import type { SlideTrial } from "../../lib/slide-trial";
import type { CourseRunState } from "./course-run";

type Pipeline = {
  processor: import("@langfuse/otel").LangfuseSpanProcessor;
  client: import("@langfuse/client").LangfuseClient;
};
let pipeline: Promise<Pipeline> | undefined;

export function courseTelemetryEnabled(): boolean {
  return ![process.env.DO_NOT_TRACK, process.env.DOJO_TELEMETRY_DISABLED].some(value => value === "1" || value === "true")
    && process.env.LANGFUSE_TRACING_ENABLED !== "false"
    && Boolean(process.env.LANGFUSE_PUBLIC_KEY && process.env.LANGFUSE_SECRET_KEY && process.env.LANGFUSE_BASE_URL);
}

async function getPipeline(): Promise<Pipeline> {
  return pipeline ??= (async () => {
    const [{ LangfuseSpanProcessor }, { LangfuseClient }, { NodeSDK }] = await Promise.all([
      import("@langfuse/otel"), import("@langfuse/client"), import("@opentelemetry/sdk-node"),
    ]);
    const processor = new LangfuseSpanProcessor({ environment: "development", mediaUploadEnabled: false, timeout: 5,
      shouldExportSpan: ({ otelSpan }) => courseTelemetryEnabled() && otelSpan.name.startsWith("dojofoo.course."),
    });
    new NodeSDK({ serviceName: "dojofoo-ui", autoDetectResources: false, logRecordProcessors: [], spanProcessors: [processor] }).start();
    return { processor, client: new LangfuseClient() };
  })();
}

/** Explicit export of recorded evidence. Span timing measures export, never fabricated learner duration. */
export async function exportSlideTrial(trial: SlideTrial): Promise<{ status: "disabled" } | { status: "exported"; traceId: string; url: string }> {
  if (!courseTelemetryEnabled()) return { status: "disabled" };
  const { processor, client } = await getPipeline();
  const { getActiveTraceId, propagateAttributes, startActiveObservation } = await import("@langfuse/tracing");
  let traceId = "";
  await propagateAttributes({ sessionId: trial.id, tags: ["dojofoo", "course-review"], metadata: { origin: "recorded-ui-trial" } }, () =>
    startActiveObservation("dojofoo.course.review", async root => {
      traceId = getActiveTraceId()!;
      root.update({ input: { course: trial.course, revision: trial.revision, run: trial.id },
        metadata: { recordedAt: trial.startedAt, timing: "export-operation", modelInvoked: false },
        output: { events: trial.events.length, findings: trial.findings, browserChecks: trial.browserChecks },
      });
      for (const event of trial.events) {
        startActiveObservation(`dojofoo.course.${event.action}`, span => {
          span.update({ input: event.before, output: event.after, level: event.error ? "WARNING" : "DEFAULT",
            ...(event.error ? { statusMessage: "Recorded action failed; local evidence contains details" } : {}),
            metadata: { eventId: event.id, chapter: event.chapter, slide: event.slide, recordedAt: event.at },
          });
        });
      }
      for (const finding of trial.findings) client.score.create({
        traceId, name: `course.${finding.criterion.toLowerCase().replace(/[^a-z0-9]+/gu, "_")}`,
        value: finding.status, dataType: "CATEGORICAL", comment: finding.explanation,
      });
      for (const finding of trial.browserChecks ?? []) client.score.create({
        traceId, name: `course.browser.${finding.criterion.toLowerCase().replace(/[^a-z0-9]+/gu, "_")}`,
        value: finding.status, dataType: "CATEGORICAL", comment: finding.explanation,
      });
    }, { asType: "evaluator" }));
  await Promise.all([processor.forceFlush(), client.flush()]);
  return { status: "exported", traceId, url: await client.getTraceUrl(traceId) };
}

/** Export the recorded section run without source bodies, local paths, or raw
 * check failures. Observation timing describes this export, not past UI time. */
export async function exportCourseRun(state: CourseRunState): Promise<{ status: "disabled" } | { status: "exported"; traceId: string; url: string }> {
  if (!courseTelemetryEnabled()) return { status: "disabled" };
  const { processor, client } = await getPipeline();
  const { getActiveTraceId, propagateAttributes, startActiveObservation } = await import("@langfuse/tracing");
  let traceId = "";
  await propagateAttributes({ sessionId: state.id, tags: ["dojofoo", "course-review", "mdx-course"] }, () =>
    startActiveObservation("dojofoo.course.review", root => {
      traceId = getActiveTraceId()!;
      root.update({ input: { course: state.course, revision: state.revision, run: state.id },
        output: { events: state.events.length, completedSections: state.completed },
        metadata: { timing: "export-operation", agentActionsObserved: state.events.some(event => event.actor === "agent") } });
      for (const event of state.events) startActiveObservation(`dojofoo.course.${event.type}`, span => {
        span.update({ input: { section: event.section, actor: event.actor, action: event.action },
          output: { event: event.type, hookId: event.hookId }, metadata: { eventId: event.id, recordedAt: event.at } });
      });
      const unique = (type: string, identity: (event: CourseRunState["events"][number]) => string) => {
        const events = state.events.filter(event => event.type === type);
        return events.length ? new Set(events.map(identity)).size === events.length ? "pass" : "fail" : "unassessed";
      };
      for (const [name, value] of [
        ["course.hook_execution_once", unique("hook.completed", event => `${event.section}/${event.hookId}`)],
        ["course.lesson_completion_once", unique("lesson.completed", event => event.section)],
        ["course.learning_and_teaching_quality", "unassessed"],
      ]) client.score.create({ traceId, name, value, dataType: "CATEGORICAL" });
    }, { asType: "evaluator" }));
  await Promise.all([processor.forceFlush(), client.flush()]);
  return { status: "exported", traceId, url: await client.getTraceUrl(traceId) };
}
