---
'create-keystone-app': patch
---

Fixes the starter not creating a first user on Node.js 24, where `Uint8Array.prototype.toHex` is not available
