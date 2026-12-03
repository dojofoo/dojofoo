import { test as base, type APIRequestContext, type BrowserContext } from "@playwright/test";

export { expect } from "@playwright/test";

// The test API the website forwards /api/v1 to (playwright.config.ts)
export const apiOrigin = process.env.DOJO_API_TEST_ORIGIN ?? `http://127.0.0.1:${process.env.DOJO_API_TEST_PORT ?? "4311"}`;

// Third-party embeds are live network: the home page's badges can hold the page's load event for as long
// as that site takes to answer. Serve a blank badge of the same size instead.
export async function fakeThirdParties(context: BrowserContext) {
  await context.route("https://vibeking.fun/**", route => route.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="250" height="60"/>',
  }));
  await context.route("https://www.scrolllaunch.com/api/badge/dojo-foo", route => route.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="220" height="48"/>',
  }));
  await context.route("https://smollaunch.com/badges/featured-dark.svg", route => route.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="250" height="60"/>',
  }));
}

export const test = base.extend({
  context: async ({ context }, use) => {
    await fakeThirdParties(context);
    await use(context);
  },
});

const decode = (text: string) => text.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

export type Head = {
  title: string | undefined;
  /** The content of the first meta tag with this name or property */
  meta: (key: string) => string | undefined;
  /** The attributes of every link tag whose attributes include these */
  links: (match: Record<string, string>) => Record<string, string>[];
  /** The first JSON-LD script's @graph */
  graph: Array<Record<string, any>>;
};

/** A page's head as the server sent it: what a crawler, an unfurler or an agent reads without running the page */
export async function head(request: APIRequestContext, path: string): Promise<Head & { status: number }> {
  const response = await request.get(path);
  const html = await response.text();
  const tags = (name: string) => [...html.matchAll(new RegExp(`<${name}\\s([^>]*?)/?>`, "g"))]
    .map(([, attributes]) => Object.fromEntries([...attributes!.matchAll(/([\w:-]+)="([^"]*)"/g)].map(([, key, value]) => [key!, decode(value!)])));
  const metas = tags("meta");
  const links = tags("link");
  const title = html.match(/<title>([^<]*)<\/title>/)?.[1];
  const jsonLd = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
  return {
    status: response.status(),
    title: title === undefined ? undefined : decode(title),
    meta: key => metas.find(meta => meta.name === key || meta.property === key)?.content,
    links: match => links.filter(link => Object.entries(match).every(([key, value]) => link[key] === value)),
    graph: jsonLd ? JSON.parse(jsonLd)["@graph"] : [],
  };
}
