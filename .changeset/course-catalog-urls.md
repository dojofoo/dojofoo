---
"@dojofoo/web": patch
"@dojofoo/uix": patch
"@dojofoo/api": patch
---

Move the course catalog to `/courses` and redirect old dojo links to published course overviews. Keep the Pydantic and Effect guides available under `/docs/courses` while their listings are unavailable.

Read the course catalog from the marketplace API at request time. Registered interactive courses can show their authored artwork, shader and lesson count.
