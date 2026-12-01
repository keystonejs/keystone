---
title: "Checkbox"
description: "A reference of Keystone's checkbox field type, configuration and options."
---

A `checkbox` field represents a boolean (`true`/`false`) value.

{% api symbol="@keystone-6/core/fields#checkbox" /%}

{% api symbol="@keystone-6/core/fields#CheckboxFieldConfig" /%}

```typescript
import { config, list } from '@keystone-6/core';
import { checkbox } from '@keystone-6/core/fields';

export default config({
  lists: {
    SomeListName: list({
      fields: {
        someFieldName: checkbox({
          defaultValue: true,
          db: { map: 'my_checkbox' },
          graphql: {
            isNonNull: {
              read: true,
              create: true,
            },
          }
        }),
        /* ... */
      },
    }),
    /* ... */
  },
  /* ... */
});
```
