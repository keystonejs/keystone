---
title: "Decimal"
description: "A reference of Keystone's decimal field type, configuration and options."
---

A `decimal` field represents a decimal value.

{% api symbol="@keystone-6/core/fields#decimal" /%}

{% api symbol="@keystone-6/core/fields#DecimalFieldConfig" /%}

```typescript
import { config, list } from '@keystone-6/core';
import { decimal } from '@keystone-6/core/fields';

export default config({
  lists: {
    SomeListName: list({
      fields: {
        someFieldName: decimal({
          defaultValue: '3.142',
          precision: 12,
          scale: 3,
          db: { map: 'my_decimal' },
          validation: {
            isRequired: true,
            max: '10000',
            min: '2',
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
