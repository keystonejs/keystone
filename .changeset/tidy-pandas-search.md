---
'@keystone-6/core': patch
---

Escape `%`, `_` and `\` in `contains`, `startsWith` and `endsWith` string filters on PostgreSQL and MySQL so they match literally instead of acting as SQL `LIKE` wildcards. SQLite is unchanged because it has no default `LIKE` escape character and Prisma does not emit an `ESCAPE` clause, so a literal `%` or `_` cannot be expressed through Prisma's filter API there.
