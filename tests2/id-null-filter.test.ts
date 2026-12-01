import assert from 'node:assert/strict'
import { test } from 'node:test'

import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { text } from '@keystone-6/core/fields'
import { setupTestSuite } from './utils.ts'

const suite = setupTestSuite({
  config: {
    lists: {
      User: list({
        access: {
          operation: allowAll,
          filter: {
            query: ({ session }) => {
              if (session?.filter === 'id') return { id: null }
              if (session?.filter === 'in') return { id: { in: null } }
              if (session?.filter === 'notIn') return { id: { notIn: null } }
              if (session?.filter === 'idUndefined') return { id: undefined }
              if (session?.filter === 'inUndefined') return { id: { in: session?.allowedIds } }
              if (session?.filter === 'notInUndefined') {
                return { id: { notIn: session?.allowedIds } }
              }
              if (session?.filter === 'equalsUndefined') {
                return { id: { equals: session?.allowedIds } }
              }
              return false
            },
          },
        },
        fields: { name: text() },
      }),
    },
  },
})

async function countUsers(where: Record<string, unknown>) {
  const { context } = await suite()
  const result = await context
    .sudo()
    .graphql.run<{ usersCount: number }, { where: Record<string, unknown> }>({
      query: 'query ($where: UserWhereInput!) { usersCount(where: $where) }',
      variables: { where },
    })
  return result.usersCount
}

test('null id filters match no items', async () => {
  const { context } = await suite()
  await context.sudo().db.User.createMany({ data: [{ name: 'a' }, { name: 'b' }] })

  for (const where of [{ id: null }, { id: { in: null } }, { id: { notIn: null } }]) {
    assert.equal(await countUsers(where), 0, JSON.stringify(where))
  }
})

test('null id filters still allow other operators to narrow results', async () => {
  const { context } = await suite()
  await context.sudo().db.User.deleteMany({
    where: (await context.sudo().db.User.findMany({ select: { id: true } })).map(user => ({
      id: user.id.toString(),
    })),
  })
  const [first, second] = await context.sudo().db.User.createMany({
    data: [{ name: 'a' }, { name: 'b' }],
    select: { id: true },
  })

  assert.equal(await countUsers({ id: { equals: first.id } }), 1)
  assert.equal(await countUsers({ id: { in: [first.id, second.id] } }), 2)
  assert.equal(await countUsers({ id: { notIn: [] } }), 2)
  assert.equal(await countUsers({ id: { not: null } }), 2)
  assert.equal(await countUsers({ id: { not: { in: null } } }), 2)
  assert.equal(await countUsers({ id: { equals: first.id, notIn: null } }), 0)
})

test('null id access filters deny every item', async () => {
  const { context } = await suite()
  await context.sudo().db.User.createMany({ data: [{ name: 'a' }, { name: 'b' }] })

  for (const filter of ['none', 'id', 'in', 'notIn']) {
    const result = await context
      .withSession({ filter })
      .graphql.run<{ usersCount: number }, Record<string, never>>({
        query: '{ usersCount }',
      })
    assert.equal(result.usersCount, 0, filter)
  }
})

test('undefined id access filters deny every item', async () => {
  const { context } = await suite()
  await context.sudo().db.User.createMany({ data: [{ name: 'a' }, { name: 'b' }] })

  for (const filter of ['idUndefined', 'inUndefined', 'notInUndefined', 'equalsUndefined']) {
    const result = await context
      .withSession({ filter })
      .graphql.run<{ usersCount: number }, Record<string, never>>({
        query: '{ usersCount }',
      })
    assert.equal(result.usersCount, 0, filter)
  }
})
