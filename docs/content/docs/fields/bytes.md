---
title: "Bytes"
description: "A reference of Keystone's bytes field type, configuration and options."
---

A `bytes` field represents binary data as a `Uint8Array` in JavaScript.

{% api symbol="@keystone-6/core/fields#bytes" /%}

{% api symbol="@keystone-6/core/fields#BytesFieldConfig" /%}

```typescript
import { config, list } from '@keystone-6/core';
import { bytes } from '@keystone-6/core/fields';

export default config({
  lists: {
    SomeListName: list({
      fields: {
        someFieldName: bytes({
          validation: { length: { max: 1024 } },
          db: { map: 'my_bytes' },
        }),
        /* ... */
      },
    }),
    /* ... */
  },
  /* ... */
});
```
