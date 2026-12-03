---
"@dojofoo/web": minor
"dojofoo": patch
"@dojofoo/agents": patch
"@dojofoo/harness": patch
---

Run the web function on Node.js 24, whose bundled OpenSSL supports hybrid post-quantum TLS. Align the web package runtime requirement with the deployed function.

Update workspace security overrides for process-spawning, glob-matching and minification dependencies. Retain the audited WebSocket adapter constraints until a coordinated runtime packaging migration passes the packed-install gate.
