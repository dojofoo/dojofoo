import { createFileRoute } from "@tanstack/react-router";

// The document host serves HTTP. The embedded router has no server routes.
export const Route = createFileRoute("/$")({});
