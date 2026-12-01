---
title: "Float"
description: "A reference of Keystone's float field type, configuration and options."
---

A `float` field represents a floating point value.

{% api symbol="@keystone-6/core/fields#float" /%}

{% api symbol="@keystone-6/core/fields#FloatFieldConfig" /%}

```typescript
import { config, list } from '@keystone-6/core';
import { float } from '@keystone-6/core/fields';

export default config({
  lists: {
    SomeListName: list({
      fields: {
        someFieldName: float({
          defaultValue: 3.14159,
          db: { map: 'my_float' },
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
