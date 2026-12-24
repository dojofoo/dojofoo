import typing from "./touch-typing/dojo.json" with { type: "json" };

// Only reviewed, explicitly public courses ship with the site. Never scan local installations.
export const publications = [typing].filter(course => course.marketplace === true && !("private" in course && course.private));

// Both the API and the prerendered site need the same listing, even when the previous API
// deployment is still serving requests during the web build.
export const publishedCourses = publications.map(course => {
  const slug = course.name;
  const id = `dojofoo/${slug}`;
  return {
    id, slug, name: course.title, source: "dojofoo", mode: "interactive" as const,
    author: course.author, description: course.description, version: course.version,
    language: course.language, framework: null, tags: course.tags,
    publishedAt: new Date(course.publication.date).toISOString(),
    repository: id, repositoryUrl: `https://github.com/dojofoo/dojofoo/tree/main/courses/${slug}`,
    url: `https://dojo.foo/courses/${id}`, sourceType: "well-known" as const,
    installUrl: `https://dojo.foo/downloads/${slug}.tgz`,
    installs: 0, kataCount: course.publication.lessons,
  };
});
