import { courseEvalsEnabled } from "../lib/course-evals";
import { Hono } from "hono";
import { resolve } from "node:path";
import { localRoutes } from "./local";
import {
  DefaultRequestHandler,
  DefaultExecutionEventBusManager,
  InMemoryTaskStore,
} from "@a2a-js/sdk/server";

import { buildAgentCard } from "./agent-card";
import { EchoExecutor } from "./executor";
import { honoAgentCardHandler } from "./a2a/agent-card";
import { honoJsonRpcHandler } from "./a2a/jsonrpc";
import { projectRoutes } from "./project/routes";
import { lessonRoutes } from "./lesson/routes";
import { controlRoutes } from "./control/routes";
import { interactiveRoutes } from "./interactive/routes";
import { authoringRoutes } from "./authoring";
import { agentApi } from "./agent-api";
import { hostPortServer } from "./host-port";
import { teachingRoutes } from "./teaching-routes";
import { requestOrigin } from "./request-origin";

/**
 * Construct the Hono app that owns all A2A routes.
 *
 * Mounted into TanStack Start via `src/routes/api/$.ts` and
 * `src/routes/.well-known/agent-card.json.ts` — both delegate to
 * `app.fetch(request)`.
 */
function buildApp() {
  // Resolve the agent card lazily so it picks up the request's host. The
  // pattern below assumes single-host dev (localhost:4567); a reverse
  // proxy / production deploy can swap to reading the forwarded headers.
  const baseUrl = process.env.DOJO_UI_BASE_URL || "http://localhost:4567";
  const agentCard = buildAgentCard({ baseUrl });

  const taskStore = new InMemoryTaskStore();
  const executor = new EchoExecutor();
  const eventBusManager = new DefaultExecutionEventBusManager();
  const requestHandler = new DefaultRequestHandler(
    agentCard,
    taskStore,
    executor,
    eventBusManager,
  );

  const app = new Hono();

  app.onError((cause, c) => {
    const message = cause instanceof Error ? cause.message : "Internal Server Error";
    return c.json({ error: message }, 500);
  });

  // Same-origin browser access only. Project APIs expose local journals and
  // cassettes, so never reflect arbitrary web origins.
  app.use("*", async (c, next) => {
    const origin = c.req.header("Origin");
    const selfOrigin = requestOrigin(c.req.raw);
    const allowOrigin = origin === selfOrigin ? origin : null;

    if (c.req.method === "OPTIONS") {
      const headers: Record<string, string> = {
        "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
      };
      if (allowOrigin) headers["Access-Control-Allow-Origin"] = allowOrigin;

      return new Response(null, {
        status: 204,
        headers,
      });
    }

    await next();
    if (allowOrigin) c.res.headers.set("Access-Control-Allow-Origin", allowOrigin);
  });

  app.route("/api/local", localRoutes);

  // Liveness. Version and build are those `dojofoo ui` started this server with: it reuses a server of its own build.
  app.get("/api/health", (c) => c.json({ ok: true, courseHost: 1, version: process.env.DOJO_UI_VERSION ?? agentCard.version, build: process.env.DOJO_UI_BUILD,
    root: resolve(process.env.DOJO_PROJECT_ROOT ?? process.cwd()), instance: process.env.DOJO_UI_INSTANCE }));

  // Local senpai project API.
  app.route("/api/project", projectRoutes);
  app.route("/api/workspaces", lessonRoutes);
  app.route("/api/control", controlRoutes);
  app.route("/api/interactive", interactiveRoutes);
  app.route("/api/workspaces/:workspaceId/courses/:courseId/interactive", interactiveRoutes);
  if (!courseEvalsEnabled) app.all("/api/authoring/:action{evals|evaluation-settings|report|reports}", c => c.notFound());
  app.route("/api/authoring", authoringRoutes);
  app.route("/api/teaching", teachingRoutes);
  // Persona hosts call back here with their per-start secret; browsers never do
  app.post("/api/host-port/*", c => hostPortServer(c.req.raw));
  app.mount("/api/v1", request => agentApi.handle(request), { replaceRequest: false });
  // A2A endpoints.
  app.get("/.well-known/agent-card.json", honoAgentCardHandler(requestHandler));
  app.post("/api/a2a/jsonrpc", honoJsonRpcHandler(requestHandler));

  return app;
}

export const app = buildApp();
