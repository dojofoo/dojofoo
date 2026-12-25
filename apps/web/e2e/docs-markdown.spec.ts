import { expect, head, test } from "./fixtures";

// Narrow integration: the docs source (content/, through Fumadocs) as the Markdown routes serve it
test("serves each docs page's Markdown at its address + .md, linked from the page", async ({ request }) => {
  const usage = await request.get("/docs.md");
  expect(usage.status()).toBe(200);
  expect(usage.headers()["content-type"]).toContain("text/markdown");
  expect(usage.headers()["link"]).toBe('</llms.txt>; rel="describedby"');
  expect(await usage.text()).toContain("# Usage");
  const quickstart = await (await request.get("/docs/quickstart.md")).text();
  const installation = await (await request.get("/docs/installation.md")).text();
  for (const command of ["npx dojofoo", "pnpm dlx dojofoo", "bunx dojofoo", "yarn dlx -p npm npx dojofoo"]) {
    expect(quickstart).toContain("`" + command + "`");
    expect(installation).toContain("`" + command + " install`");
  }
  expect((await request.get("/docs/no-such-page.md")).status()).toBe(404);
  // The page names its Markdown and the llms.txt that covers it
  const page = await head(request, "/docs/quickstart");
  expect(page.links({ rel: "alternate", type: "text/markdown" }).map(link => link.href)).toEqual(["/docs/quickstart.md"]);
  expect(page.links({ rel: "describedby" }).map(link => link.href)).toEqual(["/llms.txt"]);
  // The former address still leads there
  const former = await request.get("/llms.mdx/docs/docs/index.mdx", { maxRedirects: 0 });
  expect(former.status()).toBe(301);
  expect(new URL(former.headers()["location"]).pathname).toBe("/docs.md");
  expect((await request.get("/llms.mdx/docs/no-such-page/index.mdx")).status()).toBe(404);
});

// Narrow integration: the content-negotiation middleware (src/start.ts) in front of the docs pages
test("sends an agent that asks for Markdown to the page's .md and a browser to its HTML", async ({ request }) => {
  const asked = await request.get("/docs/quickstart", { headers: { accept: "text/markdown" }, maxRedirects: 0 });
  expect(asked.status()).toBe(307);
  expect(asked.headers()["location"]).toBe("/docs/quickstart.md");
  expect((await request.get("/docs/quickstart", { headers: { accept: "text/html,*/*;q=0.8" } })).headers()["content-type"]).toContain("text/html");
});
