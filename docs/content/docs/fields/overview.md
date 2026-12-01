---
title: 'Fields'
description: 'A reference of Keystone’s field types, and the configuration options they accept.'
---

{% hint kind="warn" %}
We recently improved this API. If you were using it prior to October 5th 2021, [read this guide](/releases/2021-10-05) for details on how to upgrade.
{% /hint %}

The `fields` option of a [list configuration](../config/lists) defines the names, types, and configuration of the fields in the list.
This configuration option takes an object with field names as keys, and configured field types as values.

This document covers the different field types which are available and the configuration options they accept.
To see how to access fields in the GraphQL API please see the [GraphQL API](../graphql/overview) docs.

```typescript
import { config, list } from '@keystone-6/core'
import {
  // Scalar types
  bytes,
  checkbox,
  integer,
  bigInt,
  json,
  float,
  decimal,
  select,
  multiselect,
  text,
  timestamp,
  calendarDay,

  // Relationship type
  relationship,

  // Virtual type
  virtual,
} from '@keystone-6/core/fields'
import { password } from '@keystone-6/auth'

// File types
import { file, image } from '@keystone-6/fields-media-multipart'

// Complex types
import { document } from '@keystone-6/fields-document'
import { cloudinaryImage } from '@keystone-6/cloudinary'

export default config({
  lists: {
    SomeListName: list({
      fields: {
        someFieldName: text({
          /* ... */
        }),
        /* ... */
      },
    }),
    /* ... */
  },
  /* ... */
})
```

## Common configuration

All field types accept a common set of configuration options.
When a field defines a default value, Keystone applies it when creating an item without an explicit value.

{% api symbol="@keystone-6/core/types#CommonFieldConfig" /%}

{% api symbol="@keystone-6/core/types#FieldGraphQLOmit" /%}

This example hides an archived item’s field once its status has loaded.

```typescript
fieldMode: ({ item }) => {
  if (item === null) return 'read'
  return item.status === 'archived' ? 'hidden' : 'edit'
}
```

Use a filter to let the Admin UI respond to form changes before the item is saved. A callback can use the session to choose whether to apply the filter.

```typescript
fieldMode: ({ context }) => {
  if (context.session?.user.role !== 'admin') return 'hidden'
  return { hidden: { status: { equals: 'archived' } } }
}
```

For Admin UI conditional config such as `fieldMode` and `isRequired`, filter objects can combine field predicates with nested `AND`, `OR`, and `NOT` groups. These are evaluated client-side in the Admin UI and do not change the GraphQL `where` input API.

```typescript
export default config({
  lists: {
    SomeListName: list({
      fields: {
        someFieldName: text({
          access: {
            /* ... */
          },
          hooks: {
            /* ... */
          },
          ui: {
            label: '...',
            views: './path/to/viewsModule',
            createView: {
              fieldMode: ({ session, context }) => 'edit',
            },
            itemView: {
              fieldMode: {
                read: {
                  status: { equals: 'archived' },
                  NOT: { canEdit: { equals: true } },
                },
              },
            },
            listView: {
              fieldMode: ({ session, context }) => 'read',
            },
          },
          graphql: {
            cacheHint: { maxAge: 60, scope: CacheScope.Private },
            omit: {
              read: true,
              create: true,
              update: true,
            },
          },
        }),
        /* ... */
      },
    }),
    /* ... */
  },
  /* ... */
})
```

## Groups

{% api symbol="@keystone-6/core#group" /%}

Fields can be grouped together in the Admin UI using the `group` function, with a customisable `label` and `description`.

```typescript
import { config, list, group } from '@keystone-6/core'
import { text } from '@keystone-6/core/fields'

export default config({
  lists: {
    SomeListName: list({
      fields: {
        ...group({
          label: 'Group label',
          description: 'Group description',
          fields: {
            someFieldName: text({
              /* ... */
            }),
            /* ... */
          },
        }),
        /* ... */
      },
    }),
    /* ... */
  },
  /* ... */
})
```

Groups also support UI `fieldDefaults` for `createView`, `itemView`, and `listView`, which apply to all fields within the group unless overridden at the field level:

```typescript
...group({
  label: 'Advanced',
  description: 'Advanced settings',
  fieldDefaults: {
    ui: {
      createView: { fieldMode: 'hidden' },
      itemView: { fieldMode: 'read' },
      listView: { fieldMode: 'hidden' },
    },
  },
  fields: {
    someFieldName: text({ /* ... */ }),
  },
})
```

## Scalar types

- [BigInt](./bigint)
- [Calendar Day](./calendarday)
- [Checkbox](./checkbox)
- [Decimal](./decimal)
- [Float](./float)
- [Integer](./integer)
- [JSON](./json)
- [Multiselect](./multiselect)
- [Password](./password)
- [Select](./select)
- [Text](./text)
- [Timestamp](./timestamp)

## Relationship type

- [Relationship](./relationship)

## Virtual type

- [Virtual](./virtual)

## File types

- [File](./file)
- [Image](./image)

## Complex types

- [Document](./document)
- [Cloudinary Image](./cloudinaryimage)

## Related resources

{% related-content %}
{% well
heading="Lists API Reference"
href="/docs/config/lists" %}
The API to configure your options used with the `list()` function.
{% /well %}
{% well
heading="GraphQL API Reference"
href="/docs/graphql/overview" %}
A complete CRUD (create, read, update, delete) GraphQL API derived from the list and field names you configure in your system.
{% /well %}
{% /related-content %}
