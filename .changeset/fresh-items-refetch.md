---
'@keystone-6/core': patch
---

Fixes the Admin UI item page showing stale values when reopened after a list action or another client's edit, by refetching the item from the network while showing the cached value
