---
title: "Integer"
description: "A reference of Keystone’s integer field type, configuration and options."
---

An `integer` field represents a 32 bit signed integer value.

{% api symbol="@keystone-6/core/fields#integer" /%}

{% api symbol="@keystone-6/core/fields#IntegerFieldConfig" /%}

```typescript
import { config, list } from '@keystone-6/core';
import { integer } from '@keystone-6/core/fields';

export default config({
  lists: {
    SomeListName: list({
      fields: {
        someFieldName: integer({
          defaultValue: 0,
          db: { map: 'my_integer' },
          validation: {
            isRequired: true,
          },
          isIndexed: 'unique',
        }),
        /* ... */
      },
    }),
    /* ... */
  },
  /* ... */
});
```
