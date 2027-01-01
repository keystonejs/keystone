---
'@keystone-6/fields-document': patch
---

Keep unreadable or dangling to-many relationship references as `{ id }` when hydrating document and structure fields, matching the to-one behaviour, so saving a hydrated value no longer drops them.
