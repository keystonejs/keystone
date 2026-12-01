---
title: 'Lists API'
description: 'Reference docs for Keystone’s Lists API, which defines the data model of your system.'
---

The `lists` property of the [system configuration](./config) object is where you define the data model, or schema, of your Keystone system.
It accepts an object with list names as keys, and `list()` configurations as values.

```typescript
import { config, list } from '@keystone-6/core'

export default config({
  lists: {
    SomeListName: list({
      fields: {
        /* ... */
      },
      actions: {
        /* ... */
      },
      access: {
        /* ... */
      },
      ui: {
        /* ... */
      },
      hooks: {
        /* ... */
      },
      graphql: {
        /* ... */
      },
      db: {
        /* ... */
      },
      isSingleton: false,
    }),
    /* ... */
  },
  /* ... */
})
```

This document will explain the configuration options which can be used with the `list()` function.

{% api symbol="@keystone-6/core#list" /%}

{% api symbol="@keystone-6/core/types#ListConfig" /%}

## fields

The `fields` option defines the names, types, and configuration of the fields in the list.
This configuration option takes an object with field names as keys and configured field types as values.

```typescript
import { config, list } from '@keystone-6/core'
import { text } from '@keystone-6/core/fields'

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

For full details on the available field types and their configuration options please see the [Fields API](../fields/overview).

## actions

The `actions` property of the list configuration object is where you define actions that can triggered for items on your list.
An action can be triggered on individual items or in bulk from the list view in the Admin UI, or directly using GraphQL.

```typescript
import { config, list, action } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { text, integer } from '@keystone-6/core/fields'

export default config({
  lists: {
    Post: list({
      access: allowAll,
      fields: {
        title: text(),
        votes: integer({ defaultValue: 0 }),
      },
      actions: {
        vote: action({
          access: allowAll,
          async resolve({ where }, context) {
            if (!where) return null
            return await context.prisma.post.update({
              where: { id: where.id },
              data: { votes: { increment: 1 } },
            })
          },
          ui: {
            label: 'Vote +1',
            icon: 'voteIcon',
          },
        }),
      },
    }),
  },
})
```

{% api symbol="@keystone-6/core/types#Action" /%}

## access

The `access` option defines the [Access Control](../guides/auth-and-access-control) rules for the list.
These rules determine which of the CRUD (create, read, update, delete) operations users are allowed to perform.

See the [Access Control API](./access-control) for full details on the available access control options.

## fieldDefaults

{% api symbol="@keystone-6/core/types#FieldDefaults" /%}

The `fieldDefaults` option provides defaults using the same nesting as field configuration. It supports `access`, `graphql.omit` and `ui.createView/itemView/listView.fieldMode`. Per-field configuration takes precedence; group UI defaults take precedence over list UI defaults.

## ui

The `ui` option controls how the list is displayed and interacted with in the Admin UI.

{% api symbol="@keystone-6/core/types#ListAdminUIConfig" /%}

```typescript
import { config, list } from '@keystone-6/core'
import { text } from '@keystone-6/core/fields'

export default config({
  lists: {
    SomeListName: list({
      fields: {
        name: text({
          /* ... */
        }),
      },
      ui: {
        label: 'Some List',

        singular: 'Item',
        plural: 'Items',
        path: 'some-list',

        labelField: 'name',
        searchFields: ['name', 'alternativeName'],
        hideNavigation: ({ session, context }) => false,
        hideCreate: ({ session, context }) => false,
        hideDelete: ({ session, context }) => false,
        listView: {
          initialColumns: ['name' /* ... */],
          initialSort: { field: 'name', direction: 'ASC' },
          initialFilter: { isPublished: { equals: true } },
          pageSize: 50,
        },
      },
      fieldDefaults: {
        ui: {
          createView: { fieldMode: ({ session, context }) => 'edit' },
          itemView: { fieldMode: ({ session, context, item }) => 'edit' },
          listView: { fieldMode: ({ session, context }) => 'read' },
        },
      },
    }),
    /* ... */
  },
  /* ... */
})
```

## hooks

The `hooks` option defines [hook](../guides/hooks) functions for the list.
Hooks allow you to execute code at different stages of the mutation lifecycle.

See the [Hooks API](./hooks) for full details on the available hook options.

## graphql

The `graphql` property allows you to configure certain aspects of the GraphQL API.

{% api symbol="@keystone-6/core/types#ListGraphQLConfig" /%}

```typescript
import { config, list } from '@keystone-6/core'

export default config({
  lists: {
    SomeListName: list({
      graphql: {
        description: '...',
        singular: '...',
        plural: '...',
        maxTake: 100,
        cacheHint: { maxAge: 60, scope: 'PRIVATE' },
        omit: {
          query: { one: true, many: true, count: true },
          create: true,
          update: true,
          delete: true,
        },
      },
      /* ... */
    }),
    /* ... */
  },
  /* ... */
})
```

## db

The `db` config option allows you to configure certain aspects of the database connection specific to this list.

{% api symbol="@keystone-6/core/types#ListDBConfig" /%}

```typescript
import { config, list } from '@keystone-6/core'

export default config({
  lists: {
    SomeListName: list({
      db: {
        idField: { kind: 'uuid' },
        map: 'table_name',
      },
      /* ... */
    }),
    /* ... */
  },
  /* ... */
})
```

## isSingleton

The `isSingleton` flag changes a list to only have support for a single row with an `id` of `1`.

With the flag set, when an item is created it is given an `id` of `1`, and when an item is queried from a list, the GraphQL `where` filter defaults to `{ id: '1' }`.

An example of when this might helpful is for editing data like your frontend configuration, when it wouldn't otherwise be checked into source control.

Abstracting singletons as a behavioural trait of lists instead of a distinct type helps developers build functions for lists without needing to know the underlying constraints, effectively ensuring that lists remain as functors.

Using GraphQL, to query a list named `seoConfiguration`, with `isSingleton` set, you can write any of the following queries

```graphql
query {
  # singular (null or an item)
  seoConfiguration {
    title
    description
  }

  # plural (0 or 1 items)
  seoConfigurations {
    title
    description
  }
}
```

In the Admin UI, lists with `isSingleton` set do not have a list view, instead redirecting you to the item view page of the item with an `id` of `1`.

The following additional constraints should be kept in mind when lists that have `isSingleton` set —

- With `id: 1` injected into respective filters, the `id` unique constraint will fail for create operations if an item already exists
- You cannot have relationships (`ref: 'Settings'`), if `Settings` is a list with `isSingleton` set
- You can however, have relationship fields in the `Settings` list, like normal

Try out our [Singleton Example](https://github.com/keystonejs/keystone/blob/main/examples/singleton/schema.ts) to see it in action.

## Related resources

{% related-content %}
{% well
heading="Fields API Reference"
href="/docs/fields/overview" %}
Defines the names, types, and configuration of Keystone fields. See all the fields and the configuration options they accept.
{% /well %}
{% well
heading="Config API Reference"
href="/docs/config/overview" %}
The API to configure all the parts of your Keystone system.
{% /well %}
{% well
heading="Example Project: Blog"
href="https://github.com/keystonejs/keystone/tree/main/examples/usecase-blog"
target="_blank" %}
A basic Blog schema with Posts and Authors. Use this as a starting place for learning how to use Keystone. It’s also a starter for other feature projects.
{% /well %}
{% /related-content %}
