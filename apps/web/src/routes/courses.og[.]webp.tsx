import { createFileRoute } from '@tanstack/react-router'

// The course catalog's card, beside the page: /courses/og.webp
export const Route = createFileRoute('/courses/og.webp')({
  server: {
    handlers: {
      GET: async () => (await import('@/lib/og-pages')).dojosCard(),
    },
  },
})
