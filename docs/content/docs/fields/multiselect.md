---
title: "Multiselect"
description: "A reference of Keystone's multiselect field type, configuration and options."
---

A `multiselect` field represents the selection of a set of values from the defined `options`.
Values can be either strings, integers, or enum values, as determined by the `type` option.
This will determine their GraphQL data type.
Unlike the `select` field, the `type` will not change the database type, `multiselect` fields are always stored as a json array in the database.

{% api symbol="@keystone-6/core/fields#multiselect" /%}

{% api symbol="@keystone-6/core/fields#MultiselectFieldConfig" /%}

```typescript
import { config, list } from '@keystone-6/core';
import { multiselect } from '@keystone-6/core/fields';

export default config({
  lists: {
    SomeListName: list({
      fields: {
        someFieldName: multiselect({
          type: 'enum',
          options: [
            { label: '...', value: '...' },
            /* ... */
          ],
          defaultValue: ['...'],
          db: { map: 'my_multiselect' },
        }),
        /* ... */
      },
    }),
    /* ... */
  },
  /* ... */
});
```
