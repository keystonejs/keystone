---
title: "Text"
description: "A reference of Keystone's text field type, configuration and options."
---

A `text` field represents a string value.

{% api symbol="@keystone-6/core/fields#text" /%}

{% api symbol="@keystone-6/core/fields#TextFieldConfig" /%}

```typescript
import { config, list } from '@keystone-6/core';
import { text } from '@keystone-6/core/fields';

export default config({
  lists: {
    SomeListName: list({
      fields: {
        someFieldName: text({
          defaultValue: '...',
          db: { map: 'my_text', nativeType: 'VarChar(40)' },
          validation: { isRequired: true },
          isIndexed: 'unique',
          ui: { displayMode: 'textarea' },
        }),
        /* ... */
      },
    }),
    /* ... */
  },
  /* ... */
});
```
