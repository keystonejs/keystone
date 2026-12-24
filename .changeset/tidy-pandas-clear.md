---
'@keystone-6/auth': patch
---

Clear the Admin UI Apollo cache when signing out, so the previous user's identity, counts and previously viewed items are not retained in the tab after sign-out or an account switch.
