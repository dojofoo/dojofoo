import { apiOrigin, expect, test } from "./fixtures";

// Narrow integration: the website's /api/v1 (routes/api/v1/$.ts) against the courses API it forwards to – here the
// API's test server, a real instance with the test catalog.
test("forwards /api/v1 requests to the courses API and hands back its answers", async ({ request }) => {
  // GET: path and query reach the API, and its status, type and body come back
  for (const path of ["/api/v1/openapi/json", "/api/v1/courses?per_page=1", "/api/v1/courses/nobody/nothing"]) {
    const [proxied, direct] = await Promise.all([request.get(path), request.get(`${apiOrigin}${path}`)]);
    expect(proxied.status(), path).toBe(direct.status());
    expect(proxied.headers()["content-type"], path).toBe(direct.headers()["content-type"]);
    expect(await proxied.text(), path).toBe(await direct.text());
  }
  expect((await (await request.get("/api/v1/openapi/json")).json()).paths["/api/v1/courses"].get.operationId).toBe("listCourses");
  expect((await (await request.get("/api/v1/courses?per_page=1")).json()).pagination.perPage).toBe(1);
  // POST: the body reaches the API, which records it
  const instanceId = `playwright-proxy-${Date.now()}`;
  const metrics = async () => (await (await request.get(`${apiOrigin}/api/v1/courses/dojofoo/effect-ts/metrics`)).json()) as { started: number };
  const before = await metrics();
  const posted = await request.post("/api/v1/events", { data: { instanceId, courseId: "dojofoo/effect-ts", event: "started", kata: "001-lesson" } });
  expect(posted.status()).toBe(202);
  expect((await metrics()).started).toBe(before.started + 1);
});
