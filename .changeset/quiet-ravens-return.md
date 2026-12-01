---
'@keystone-6/core': patch
---

Fixes null `id` filters matching every item instead of no items, and prevents undefined `id` operands in access control filters from being dropped
