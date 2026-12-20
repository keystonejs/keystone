---
'@keystone-6/core': patch
---

Fixes the Admin UI `float` field accepting text such as `2,75` or `3 apples` and silently saving a truncated number
