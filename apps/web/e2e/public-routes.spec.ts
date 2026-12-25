import { expect, head, type Head, test } from "./fixtures";

// What crawlers, unfurlers and agents read: the server's answers, without a browser

function expectSocialImage(page: Head, url: string, alt: string | RegExp) {
  expect(page.meta("og:image")).toBe(url);
  expect(page.meta("og:image:type")).toBe("image/webp");
  expect(page.meta("og:image:width")).toBe("1200");
  expect(page.meta("og:image:height")).toBe("630");
  expect(page.meta("og:image:alt")).toMatch(alt);
  expect(page.meta("twitter:card")).toBe("summary_large_image");
  expect(page.meta("twitter:image")).toBe(url);
  expect(page.meta("twitter:image:alt")).toMatch(alt);
}

test("describes the home page with the site's card, icons and structured data", async ({ request }) => {
  const home = await head(request, "/");
  expectSocialImage(home, "https://dojo.foo/og.webp", /Dojo\.foo/);
  expect(home.title).toBe("AI mentors, teachers and personas you can install");
  expect(home.meta("og:site_name")).toBe("Dojo.foo");
  expect(home.meta("og:url")).toBe("https://dojo.foo/");
  expect(home.links({ rel: "canonical" }).map(link => link.href)).toEqual(["https://dojo.foo/"]);
  expect(home.links({ rel: "icon", type: "image/x-icon" }).map(link => link.href)).toEqual(["/favicon.ico"]);
  expect(home.links({ rel: "icon", type: "image/svg+xml" }).map(link => link.sizes)).toEqual(["any"]);
  expect(home.links({ rel: "apple-touch-icon" }).map(link => link.href)).toEqual(["/apple-touch-icon.png"]);
  expect(home.links({ rel: "manifest" }).map(link => link.href)).toEqual(["/site.webmanifest"]);
  // The site's name for search results comes from WebSite on the home page, not from every title
  expect(home.graph.map(node => node["@type"])).toEqual(["WebSite", "Organization", "SoftwareApplication", "FAQPage"]);
  expect(home.graph[0]).toMatchObject({ name: "Dojo.foo", url: "https://dojo.foo/" });
  // The FAQ as the page shows it: landing-performance.spec.ts
  const faq = home.graph[3]!.mainEntity as { name: string; acceptedAnswer: { text: string } }[];
  const names = faq.map(item => item.name);
  for (const removed of ["What does dojo mean?", "How do I start a course?", "Does Dojo.foo see my code?"]) expect(names).not.toContain(removed);
  expect(faq.find(item => item.name === "Is it safe to install a course?")?.acceptedAnswer.text).toBe("Generally, yes. We run security checks from known providers, similar to skills.sh, to assess courses before you install them.");
});

test("names each page without repeating the site's name and gives a docs page its own card", async ({ request }) => {
  const docs = await head(request, "/docs");
  // Its own card, at its path
  expectSocialImage(docs, "https://dojo.foo/docs/og.webp", /^Usage$/);
  expect(docs.meta("og:type")).toBe("article");
  expect(docs.meta("og:title")).toBe("Usage");
  expect(docs.meta("twitter:title")).toBe("Usage");
  expect(docs.title).toBe("Usage");
  expect(docs.links({ rel: "canonical" }).map(link => link.href)).toEqual(["https://dojo.foo/docs"]);
  expect(docs.graph[0]).toMatchObject({ "@type": ["Article", "TechArticle"], headline: "Usage", url: "https://dojo.foo/docs" });
  expect((await head(request, "/courses")).title).toBe("Find your dojo – Free coding courses with an AI sensei");
  const quickstart = await head(request, "/docs/quickstart");
  expect(quickstart.title).toBe("Quickstart");
  expect(quickstart.graph[1]!.itemListElement.map((item: { name: string }) => item.name)).toEqual(["Usage", "Quickstart"]);
});

test("describes the site for language models", async ({ request }) => {
  const index = await (await request.get("/llms.txt")).text();
  expect(index.startsWith("# Dojo.foo\n\n> ")).toBe(true);
  expect(index).toContain("npx dojofoo");
  expect(index).toContain("](https://dojo.foo/docs/quickstart)");
  const full = await request.get("/llms-full.txt");
  expect(full.headers()["content-type"]).toContain("text/plain");
  expect((await full.text()).startsWith("# Dojo.foo docs")).toBe(true);
});

test("lists the pages to index and keeps the auth pages out", async ({ request }) => {
  const sitemap = await (await request.get("/sitemap.xml")).text();
  for (const path of ["/", "/courses", "/docs", "/docs/quickstart"]) expect(sitemap).toContain(`<loc>https://dojo.foo${path}</loc>`);
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
  expect(new Set(urls).size).toBe(urls.length);
  expect(sitemap).not.toContain("<loc>https://dojo.foo/dojos");
  expect(urls).toContain("https://dojo.foo/courses/dojofoo/effect-ts");
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).not.toContain("Disallow: /sign-in");
  expect(robots).not.toContain("Disallow: /sign-up");
  expect(robots).not.toContain("Disallow: /device");
  expect(robots).toContain("Sitemap: https://dojo.foo/sitemap.xml");
  for (const path of ["/sign-in", "/sign-up", "/device", "/forgot-password"]) {
    const page = await head(request, path);
    expect(page.status, path).toBe(200);
    expect(page.meta("robots"), path).toBe("noindex, nofollow");
  }
});

test("server-renders the catalog and course pages, cached at the edge", async ({ request }) => {
  const home = await request.get("/");
  expect(home.status()).toBe(200);
  expect(home.headers()["cache-control"]).toContain("s-maxage=300");
  const homeHtml = await home.text();
  expect(homeHtml).toContain("Effect TS");
  expect(homeHtml).not.toContain("Loading courses");
  const course = await request.get("/courses/dojofoo/effect-ts");
  expect(course.status()).toBe(200);
  expect(course.headers()["cache-control"]).toContain("s-maxage=300");
  const courseHtml = await course.text();
  // The lesson-by-lesson chart's list, one item per lesson
  expect(new Set(courseHtml.match(/<li>Lesson \d+, /g)).size).toBe(40);
  expect(courseHtml).not.toContain("Loading course");
  for (const [from, to] of [
    ["/dojos?from=docs", "/courses?from=docs"],
    ["/dojos/dojofoo/build-llm", "/courses/dojofoo/build-llm"],
    ["/dojos/pydantic-agents", "/courses/dojofoo/pydantic"],
    ["/dojos/effect-ts", "/courses/dojofoo/effect-ts"],
  ] as const) {
    const response = await request.get(from, { maxRedirects: 0 });
    expect(response.status(), from).toBe(308);
    expect(response.headers().location, from).toBe(to);
  }
  // The course's former owner still leads to its page
  const legacy = await request.get("/courses/dojocho/effect-ts");
  expect(legacy.status()).toBe(200);
  expect(await legacy.text()).toMatch(/<h1[^>]*>Effect TS<\/h1>/);
});

for (const path of ["/docs", "/docs/quickstart", "/docs/installation", "/docs/installation/pi-roam", "/authoring", "/authoring/authoring-ui", "/authoring/manual", "/authoring/publish"]) {
  test(`publishes article metadata and matching update dates on ${path}`, async ({ request }) => {
    const response = await request.get(path);
    expect(response.status()).toBe(200);
    const html = await response.text();
    const metadata = await head(request, path);
    const article = metadata.graph.find(node => [node["@type"]].flat().includes("Article"));
    expect(article).toBeDefined();
    expect(article!["@type"]).toContain("TechArticle");
    expect(article!.dateModified).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(Number.isNaN(Date.parse(article!.dateModified))).toBe(false);
    expect(article!.author).toMatchObject({ "@type": "Organization", name: "Dojo.foo", url: "https://dojo.foo/" });
    expect(article!.mainEntityOfPage).toBe(`https://dojo.foo${path}`);
    expect(metadata.meta("article:modified_time")).toBe(article!.dateModified);
    expect(html).toContain(`dateTime="${article!.dateModified}"`);
    expect(html).toContain("Last updated");
  });
}
