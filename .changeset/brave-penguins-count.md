---
'@keystone-6/core': patch
---

Fixes omitted `bigInt` fields with an autoincrement default on PostgreSQL. Required `integer` fields with a default now reject explicit `null` on create and update.
