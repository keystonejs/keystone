---
title: "Select"
description: "A reference of Keystone's select field type, configuration and options."
---

A `select` field represents the selection of one of fixed set of values.
Values can be either strings, integers, or enum values, as determined by the `type` option.
This will determine their GraphQL data type, as well as their database storage type except for `enum` on SQLite
where the GraphQL type will be an enum but it will be represented as a string in the database.

{% api symbol="@keystone-6/core/fields#select" /%}

{% api symbol="@keystone-6/core/fields#SelectFieldConfig" /%}

```typescript
import { config, list } from '@keystone-6/core';
import { select } from '@keystone-6/core/fields';

export default config({
  lists: {
    SomeListName: list({
      fields: {
        someFieldName: select({
          type: 'enum',
          options: [
            { label: '...', value: '...' },
            /* ... */
          ],
          defaultValue: '...',
          db: { map: 'my_select' },
          validation: { isRequired: true, },
          isIndexed: 'unique',
          ui: { displayMode: 'select' },
        }),
        /* ... */
      },
    }),
    /* ... */
  },
  /* ... */
});
```
