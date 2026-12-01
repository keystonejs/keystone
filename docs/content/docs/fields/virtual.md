---
title: "Virtual"
description: "A reference of Keystone's virtual field type, configuration and options."
---

A `virtual` field represents a value which is computed at read time, rather than stored in the database.
See the [virtual fields guide](../guides/virtual-fields) for details on how to use virtual fields.

{% api symbol="@keystone-6/core/fields#virtual" /%}

{% api symbol="@keystone-6/core/fields#VirtualFieldConfig" /%}

```typescript
import { config, createSchema, g, list } from '@keystone-6/core';
import { virtual } from '@keystone-6/core/fields';

export default config({
  lists: {
    SomeListName: list({
      fields: {
        someFieldName: virtual({
          field: g.field({
            type: g.String,
            args: { something: g.arg({ type: g.Int }) },
            resolve(item, args, context, info) {

            }
          })
        }),
        /* ... */
      },
    }),
    /* ... */
  },
  /* ... */
});
```
