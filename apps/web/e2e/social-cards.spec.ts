import { expect, test } from "./fixtures";

// Narrow integration: the social card renderer (lib/og-pages, through Takumi) behind each page's address + /og.webp
test("draws the site's card and each page's own as WebP, and 404s for pages that don't exist", async ({ request }) => {
  const site = await request.get("/og.webp");
  expect(site.status()).toBe(200);
  expect(site.headers()["content-type"]).toContain("image/webp");
  expect(site.headers()["cache-control"]).toContain("s-maxage=3600");
  const bytes = await site.body();
  expect(bytes.subarray(0, 4).toString()).toBe("RIFF");
  expect(bytes.subarray(8, 12).toString()).toBe("WEBP");
  for (const path of ["/docs/quickstart/og.webp", "/authoring/og.webp", "/courses/og.webp", "/courses/dojofoo/effect-ts/og.webp"]) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    expect(response.headers()["content-type"], path).toContain("image/webp");
  }
  for (const path of ["/og/docs/quickstart/og.webp", "/docs/no-such-page/og.webp", "/courses/nobody/nothing/og.webp"]) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
  // The old address still leads to the site's card
  const former = await request.get("/og/landing.webp", { maxRedirects: 0 });
  expect(former.status()).toBe(302);
  expect(former.headers()["location"]).toBe("/og.webp");
});
