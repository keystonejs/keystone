---
title: "Relationship"
description: "A reference of Keystone's relationship field type, configuration and options."
---

A `relationship` field represents a relationship between two lists.

Read our [relationships guide](../guides/relationships) for details on Keystone’s relationship model and how to configure them in your project.

{% api symbol="@keystone-6/core/fields#relationship" /%}

{% api symbol="@keystone-6/core/fields#RelationshipFieldConfig" /%}

```typescript
import { config, list } from '@keystone-6/core';
import { relationship } from '@keystone-6/core/fields';

export default config({
  lists: {
    SomeListName: list({
      fields: {
        someFieldName: relationship({
          ref: 'Post.author',
          many: false,
          db: {
            foreignKey: {
              map: 'foreign_id',
            },
          },
          ui: {
            hideCreate: false,
            displayMode: 'select',
            labelField: 'name',
          },
        }),
        /* ... */
      },
    }),
    /* ... */
  },
  /* ... */
});
```

## GraphQL

For to-many relationships (`many: true`), the update input type includes `connect`, `disconnect`, and `set` fields:

- `connect`: Nominate an item to relate to this item.
- `disconnect`: Disconnect any relationships to this item.
- `set`: Replace the set of related items (disconnects, then connects the nominated items).
