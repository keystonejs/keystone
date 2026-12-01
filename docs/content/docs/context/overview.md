---
title: 'Context Overview'
description: "The Context object is the primary API entry point for all of the run-time functionality of your system. It's APIs can be used to write things like access control, hooks, testing and GraphQL schema extensions."
---

The `Context` object is the primary API entry point for all of the run-time functionality of your Keystone system.
In GraphQL, a [`context`](https://graphql.org/learn/execution/#root-fields-resolvers) is a value which is provided to every resolver and holds important contextual information such as the currently logged in user, or access to a database.
Keystone makes a `Context` object available as the context of all resolvers in the system.
The APIs provided by the `Context` object can be used to write the business logic for things like [access control](../guides/auth-and-access-control), [hooks](../guides/hooks), [testing](../guides/testing) and GraphQL [schema extensions](../guides/schema-extension).

For a context typed for your project, import `Context` from `generated/keystone/types`.

{% api symbol="@keystone-6/core/types#KeystoneContext" /%}

### HTTP headers

Use the WHATWG [`Headers`](https://developer.mozilla.org/en-US/docs/Web/API/Headers) methods to read `context.req` and update `context.res`.

### Database API

See the [Database API](./db-items) for usage examples.

### GraphQL helpers

{% api symbol="@keystone-6/core/types#KeystoneGraphQLAPI" /%}

#### Typed GraphQL documents {% #typed-graphql-documents %}

You can use tools like [gql.tada](https://gql-tada.0no.co) to write typed operations against Keystone's generated `schema.graphql`. TypeScript infers the result type and checks the variables you supply.

```typescript
import { graphql } from './tada'

const AuthorById = graphql(`
  query AuthorById($id: ID!) {
    author(where: { id: $id }) {
      id
      name
    }
  }
`)

const { author } = await context.graphql.run({
  query: AuthorById,
  variables: { id: 'author-id' },
})
```

The [Keystone gql.tada example](https://github.com/keystonejs/keystone/tree/main/examples/graphql-gql.tada) shows how to configure `graphql()`.
The helpers also accept `TypedDocumentNode` values from other libraries. See the [GraphQL Code Generator example](https://github.com/keystonejs/keystone/tree/main/examples/graphql-codegen).

GraphQL strings and plain [`DocumentNode`](https://graphql.org/graphql-js/language/#parse) objects also work though they will not have typed results or variables.

### Session API

See the [Session API](../config/session) for how to define your application’s session type.

### New context creators

Keystone applies access control using the current context and its session. The following functions create a new `Context` with different settings.

Keystone's built-in server copies outgoing headers to the HTTP response automatically. In custom integrations, supply a mutable `Headers` object as `res` and copy its contents to response headers before sending the response. Preserve separate `Set-Cookie` values with `res.getSetCookie()` rather than combining them into one header.

### Database access

The `Context` object exposes the underlying database driver directly via `context.prisma`, which is a [Prisma Client](https://www.prisma.io/docs/reference/api-reference/prisma-client-reference) object.

{% hint kind="warn" %}
Access through `context.prisma` bypasses the GraphQL schema and Keystone access control.
{% /hint %}

### Transactions

`transaction(fn, options)`: Runs `fn` inside a Prisma transaction and passes it a new `Context` object backed by the transaction client. The optional `options` argument is forwarded to Prisma's `$transaction` call.

## Related resources

{% related-content %}
{% well
heading="DB API Reference"
href="/docs/context/db-items" %}
The API for running CRUD operations against the internal GraphQL resolvers in your system. It returns internal item objects, which can be returned from GraphQL resolvers.
{% /well %}
{% /related-content %}
