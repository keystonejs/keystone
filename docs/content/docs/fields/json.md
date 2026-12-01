---
title: "JSON"
description: "A reference of Keystone's json field type, configuration and options."
---

A `json` field represents a JSON blob.
Currently the `json` field is non-orderable and non-filterable.

{% api symbol="@keystone-6/core/fields#json" /%}

{% api symbol="@keystone-6/core/fields#JsonFieldConfig" /%}

```typescript
import { config, list } from '@keystone-6/core';
import { json } from '@keystone-6/core/fields';

export default config({
  lists: {
    SomeListName: list({
      fields: {
        someFieldName: json({
          defaultValue: { something: true },
          db: { map: 'my_json' },
        }),
        /* ... */
      },
    }),
    /* ... */
  },
  /* ... */
});
```
