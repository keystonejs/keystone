---
title: "Timestamp"
description: "A reference of Keystone's timestamp field type, configuration and options."
---

A `timestamp` field represents a date time value in ISO8601 format.

{% api symbol="@keystone-6/core/fields#timestamp" /%}

{% api symbol="@keystone-6/core/fields#TimestampFieldConfig" /%}

```typescript
import { config, list } from '@keystone-6/core';
import { timestamp } from '@keystone-6/core/fields';

export default config({
  lists: {
    SomeListName: list({
      fields: {
        someFieldName: timestamp({
          defaultValue: '1970-01-01T00:00:00.000Z',
          db: { map: 'my_timestamp' },
          validation: { isRequired: true },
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
