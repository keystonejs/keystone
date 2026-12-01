---
title: "Relationship"
description: "A reference of Keystone's relationship field type, configuration and options."
---

A `relationship` field represents a relationship between two lists.

Read our [relationships guide](../guides/relationships) for details on Keystone’s relationship model and how to configure them in your project.

{% api symbol="@keystone-6/core/fields#relationship" /%}

{% api symbol="@keystone-6/core/fields#RelationshipFieldConfig" /%}

{% playground example="relationship" adminPath="/authors/1" adminBelow=true /%}

## GraphQL

For to-many relationships (`many: true`), the update input type includes `connect`, `disconnect`, and `set` fields:

- `connect`: Nominate an item to relate to this item.
- `disconnect`: Disconnect any relationships to this item.
- `set`: Replace the set of related items (disconnects, then connects the nominated items).
