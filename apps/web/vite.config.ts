import react from '@vitejs/plugin-react';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import { globSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import mdx from 'fumadocs-mdx/vite';
import { nitro } from 'nitro/vite';
import { wgslVitePlugin } from 'vgpu/client';
import { monacoAssets } from '../../packages/ui/monaco-assets';
import { courseDownloads } from './scripts/course-downloads';

const appRoot = dirname(fileURLToPath(import.meta.url));
courseDownloads(appRoot);
const docsRoot = resolve(appRoot, 'content');
const docsPaths = globSync('**/*.mdx', { cwd: docsRoot }).map((file) => {
  const slug = relative(docsRoot, resolve(docsRoot, file))
    .replace(/(?:^|\/)index\.mdx$/, '')
    .replace(/\.mdx$/, '');
  return `/${slug}`;
});
// The docs pages served by routes/$.tsx, excluding Markdown, text and social cards.
const docsPages = '^/(?!.*\\.(?:md|txt|webp)$)(?:docs|authoring|developers)(?:/.*)?$';
// The prerendered HTML would answer first, so a request that may prefer Markdown goes to the server (start.ts). Nitro's
// type leaves out the Build Output API's `has`, which it passes on as written
const markdownRequests = { src: docsPages, has: [{ type: 'header', key: 'accept', value: '.*text/(?:markdown|x-markdown|plain).*' }], dest: '/__server' };

export default defineConfig({
  // Public branding uses one icon family; app and Storybook builds retain their selector.
  define: { "__UIX_ICON_SET__": JSON.stringify("mingcute") },
  server: {
    port: Number(process.env.PORT) || 3000,
    host: process.env.HOST || 'localhost',
    allowedHosts: ['dojofoo.td', 'host.docker.internal', 'localhost', '127.0.0.1'],
    proxy: {
      '/api/v1': process.env.DOJO_API_ORIGIN ?? 'https://dojo.foo',
    },
  },
  resolve: {
    tsconfigPaths: true,
    alias: { 'shiki/core': 'shiki/dist/core.mjs' },
  },
  optimizeDeps: {
    // Generated MDX discovers this Fumadocs dependency after the initial crawl.
    // Include it up front so opening docs cannot invalidate in-flight modules.
    include: ['fumadocs-ui > @fuma-translate/react'],
  },
  // The social cards' maps (scripts/og-ground.mjs): binary, inlined into the server (lib/og-ground)
  assetsInclude: ['**/*.bin'],
  plugins: [
    monacoAssets(),
    wgslVitePlugin(),
    mdx(await import('./source.config.js')),
    tailwindcss(),
    tanstackStart({
      server: { build: { inlineCss: true } },
      prerender: {
        enabled: true,
        autoStaticPathsDiscovery: false,
        crawlLinks: false,
        failOnError: true,
      },
      pages: [...new Set(['/', '/courses', ...docsPaths.map((path) => path.replace(/\/+$/, '') || '/')])].map((path) => ({ path })),
    }),
    react(),
    nitro({
      preset: 'vercel',
      vercel: {
        functions: {
          runtime: 'nodejs24.x',
          architecture: 'arm64',
          supportsResponseStreaming: true,
        },
        // Ahead of nitro's routes: a docs page answers in HTML or, to an agent that asks for it, in Markdown (start.ts)
        config: {
          version: 3,
          routes: [
            { src: docsPages, headers: { vary: 'Accept' }, continue: true },
            markdownRequests,
          ],
        },
      },
      compressPublicAssets: {
        brotli: true,
        gzip: true,
      },
      // Keep the native loader external and ship its platform bindings intact.
      traceDeps: ['react', '@takumi-rs/core'],
      minify: true,
      routeRules: {
        // No other site may frame the pages (clickjacking); a starter policy that leaves the inline scripts of the
        // prerendered pages alone – they would need per-request nonces for a script allowlist
        '/**': {
          headers: {
            'content-security-policy': "frame-ancestors 'self'; object-src 'none'; base-uri 'self'",
            'x-frame-options': 'SAMEORIGIN',
            'x-content-type-options': 'nosniff',
          },
        },
        '/assets/**': {
          headers: { 'cache-control': 'public, max-age=31536000, immutable' },
        },
      },
    }),
  ],
});
