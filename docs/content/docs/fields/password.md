---
title: "Password"
description: "A reference of Keystone's password field type, configuration and options."
---

A `password` field from `@keystone-6/auth` represents a hashed password value.

{% api symbol="@keystone-6/auth#password" /%}

{% api symbol="@keystone-6/auth#PasswordFieldConfig" /%}

```typescript
import { config, list } from '@keystone-6/core';
import { password } from '@keystone-6/auth';

export default config({
  lists: {
    SomeListName: list({
      fields: {
        someFieldName: password({
          db: { map: 'password_field' },
          validation: {
            length: { min: 10, max: 1000 },
            isRequired: true,
          },
        }),
        /* ... */
      },
    }),
    /* ... */
  },
  /* ... */
});
```
