import { redirect } from '@tanstack/react-router';
import { createCsrfMiddleware, createMiddleware, createStart } from '@tanstack/react-start';
import { isMarkdownPreferred } from 'fumadocs-core/negotiation';
import { getMarketplaceCourses } from './lib/courses';
import { SITE_URL } from './lib/site';

// Start's own default, which a start instance replaces: server functions only answer this site
const csrfMiddleware = createCsrfMiddleware({ filter: (ctx) => ctx.handlerType === 'serverFn' });

// The old catalog and its two hand-written guides shared /dojos. Only a
// published listing can serve a course overview, so keep its guide reachable.
const legacyDojos = createMiddleware().server(async ({ next, request }) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') return next();
  const { pathname, search } = new URL(request.url);
  const path = pathname.replace(/\/$/, '');
  const moved = (to: string, status = 308) => new Response(null, {
    status, headers: { Location: to + search, Vary: 'Accept' },
  });
  if (path === '/dojos') return moved('/courses');
  if (path === '/dojos/og.webp') return moved('/courses/og.webp');
  if (path === '/dojos.md') return moved('/docs/courses.md');
  const match = /^\/dojos\/(pydantic-agents|effect-ts)(\.md|\/og\.webp)?$/.exec(path);
  if (!match) {
    const course = /^\/dojos\/(?:([a-zA-Z0-9_-]+)\/)?([a-zA-Z0-9_-]+)$/.exec(path);
    if (!course) return next();
    const id = (course[1] ?? 'dojofoo') + '/' + course[2];
    const catalog = await getMarketplaceCourses(process.env.DOJO_API_ORIGIN ?? SITE_URL).catch(() => []);
    return catalog.some(item => item.id === id) ? moved('/courses/' + id) : next();
  }
  const guide = '/docs/courses/' + match[1];
  if (match[2]) return moved(guide + match[2]);
  if (isMarkdownPreferred(request)) return moved(guide + '.md');
  const slug = match[1] === 'pydantic-agents' ? 'pydantic' : 'effect-ts';
  const catalog = await getMarketplaceCourses(process.env.DOJO_API_ORIGIN ?? SITE_URL).catch(() => []);
  if (catalog.some(course => course.source === 'dojofoo' && course.slug === slug)) {
    return moved('/courses/dojofoo/' + slug);
  }
  return moved(guide, 307);
});

// An agent that asks for Markdown (Accept: text/markdown) gets a docs page's .md, as in Fumadocs' TanStack Start example.
// The prerendered pages bypass the server, so vite.config.ts sends such requests here
const markdownMiddleware = createMiddleware().server(async ({ next, request }) => {
  const url = new URL(request.url);
  if ((request.method === 'GET' || request.method === 'HEAD') && !/\.(md|txt)$/.test(url.pathname) && isMarkdownPreferred(request)) {
    const { source } = await import('@/lib/source');
    const page = source.getPageByUrl(url.pathname.replace(/(.)\/$/, '$1'));
    if (page) throw redirect({ href: `${page.url}.md`, headers: { Vary: 'Accept' } });
  }
  return next();
});

export const startInstance = createStart(() => ({ requestMiddleware: [csrfMiddleware, legacyDojos, markdownMiddleware] }));
