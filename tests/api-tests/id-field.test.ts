import { describe, expect, test } from 'vitest'
import { randomBytes } from 'node:crypto'
import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { text } from '@keystone-6/core/fields'
import { setupTestRunner } from '@keystone-6/api-tests/test-runner'
import { validate as isUuid } from 'uuid'
import { dbProvider, expectBadUserInput } from './utils.ts'
import { mutation, query } from './run-field.ts'

export function assertNever(arg: never) {
  throw new Error('expected to never be called but received: ' + JSON.stringify(arg))
}

const fixtures = [
  {
    kind: 'autoincrement',
    type: 'Int',
    error: 'Only a int can be passed to id filters',
    expect: (id: any, idStr: string) => {
      expect(id).toBe(1)
      expect(idStr).toEqual('1')
    },
    accept: [], // doesn't accept anything
    reject: [null, '', 'abc', 'abc123', 'asdfqwerty'],
  } as const,
  ...(dbProvider === 'sqlite'
    ? []
    : ([
        {
          kind: 'autoincrement',
          type: 'BigInt',
          error: 'Only a bigint can be passed to id filters',
          expect: (id: any, idStr: string) => {
            expect(id).toBe(1n)
            expect(idStr).toEqual('1')
          },
          accept: [], // doesn't accept anything
          reject: [null, '', 'abc', 'abc123', 'asdfqwerty'],
        } as const,
      ] as const)),

  {
    kind: 'cuid',
    type: undefined,
    error: 'Only a string can be passed to id filters',
    expect: (id: any, idStr: string) => {
      expect(typeof id).toBe('string')
      expect(id[0] === 'c').toBe(true)
      expect(idStr).toBe(id)
    },
    accept: ['c111111111111111111111111'],
    reject: [null],
  } as const,

  {
    kind: 'random',
    type: undefined,
    error: 'Only a string can be passed to id filters',
    expect: (id: any, idStr: string) => {
      expect(typeof id).toBe('string')
      expect(id.length).toBe(43)
      expect(Buffer.from(id, 'base64url').length).toBe(32)
      expect(idStr).toBe(id)
    },
    accept: ['AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE'],
    reject: [null],
  } as const,

  {
    kind: 'uuid',
    type: undefined,
    error: 'Only a string can be passed to id filters',
    expect: (id: any, idStr: string) => {
      expect(typeof id).toBe('string')
      expect(isUuid(id)).toBe(true)
      expect(idStr).toBe(id)
    },
    accept: ['11111111-1111-1111-b111-111111111111'],
    reject: [null],
  } as const,

  {
    kind: 'string',
    type: undefined,
    error: 'Only a string can be passed to id filters',
    expect: (id: any, idStr: string) => {
      expect(typeof id).toBe('string')
      expect(id.length).toBe(20)
      expect(Buffer.from(id, 'hex').length).toBe(10)
      expect(idStr).toBe(id)
    },
    accept: ['aaaaaaaaaaaaaaaaaaaa'],
    reject: [null],
    hooks: {
      resolveInput: {
        create: ({ resolvedData }: any) => {
          return {
            ...resolvedData,
            id: randomBytes(10).toString('hex'),
          }
        },
      },
    },
  } as const,
]

for (const fixture of fixtures) {
  const { expect: expectFn, error, hooks = {}, ...idField } = fixture
  const runner = setupTestRunner({
    config: {
      db: {
        idField,
      },
      lists: {
        User: list({
          access: allowAll,
          fields: {
            name: text(),
          },
          hooks,
        }),
      },
    },
  })

  const { kind, type } = idField
  const name = `${kind}:${type ?? ''}`

  describe(name, () => {
    test(
      `Create defaults to the expected identifier type`,
      runner(async ({ context }) => {
        const { id } = await mutation(context).createUser<{ id: string }>({
          data: { name: 'something' },
          query: 'id',
        })
        const dbItem = await context.db.User.findOne({ where: { id } })

        expect(dbItem).not.toBe(null)
        if (!dbItem) return
        expectFn(dbItem.id, id)
      })
    )

    for (const id of fixture.accept) {
      test(
        `Create can accept ${id}`,
        runner(async ({ context }) => {
          await context.prisma.user.create({ data: { id, name: 'nobody' } })
          const dbItem = await context.db.User.findOne({ where: { id } })

          expect(dbItem).not.toBe(null)
          if (!dbItem) return
          expect(dbItem.id).toBe(id)
          expectFn(dbItem.id, id)
        })
      )
    }

    test(
      `findOne works`,
      runner(async ({ context }) => {
        const { id: dbId } = await context.db.User.createOne({
          data: { name: 'something' },
          select: { id: true },
        })
        await context.db.User.createOne({ data: { name: 'another' } })
        const id = dbId.toString()
        const item = await query(context).user<{ id: string }>({ where: { id }, query: 'id' })
        expect(item.id).toBe(id)
      })
    )

    test(
      `findMany works`,
      runner(async ({ context }) => {
        const { id: dbId } = await context.db.User.createOne({
          data: { name: 'something' },
          select: { id: true },
        })
        await context.db.User.createOne({ data: { name: 'another' } })
        const id = dbId.toString()
        const items = await query(context).users<{ id: string }[]>({
          where: { id: { equals: id } },
          query: 'id',
        })
        expect(items).toHaveLength(1)
        expect(items[0].id).toBe(id)
      })
    )

    const operators = ['equals', 'in', 'notIn', 'lt', 'lte', 'gt', 'gte', 'not'] as const
    for (const filter of [
      null,
      ...operators.map(key => ({ [key]: null })),
      { not: { in: null } },
    ]) {
      test(
        `findMany rejects ${JSON.stringify({ id: filter })}`,
        runner(async ({ context }) => {
          const { data, errors } = await context.graphql.raw({
            query: `query ($where: UserWhereInput) { users(where: $where) { id } }`,
            variables: { where: { id: filter } },
          })
          expectBadUserInput(errors, [{ path: ['users'], message: error }])
          expect(data).toEqual({ users: null })
        })
      )
    }

    for (const id of fixture.reject) {
      test(
        `Throws an error when filtering (uniquely) with ${JSON.stringify(id)}`,
        runner(async ({ context }) => {
          const { data, errors } = await context.graphql.raw({
            query: `query ($id: ID) { user(where: { id: $id }) { id } }`,
            variables: { id },
          })
          expectBadUserInput(errors, [
            {
              path: ['user'],
              message:
                id === null ? 'The key "id" in UserWhereUniqueInput cannot be set to null' : error,
            },
          ])
          expect(data).toEqual({ user: null })
        })
      )

      test(
        `Throws an error when filtering with ${JSON.stringify(id)}`,
        runner(async ({ context }) => {
          const { data, errors } = await context.graphql.raw({
            query: `query ($id: ID) { users(where: { id: { equals: $id } }) { id } }`,
            variables: { id },
          })
          expectBadUserInput(errors, [{ path: ['users'], message: error }])
          expect(data).toEqual({ users: null })
        })
      )
    }
  })
}

// TODO: remove, this should be on the user
describe('case insensitive id filters', () => {
  {
    const runner = setupTestRunner({
      config: {
        db: { idField: { kind: 'uuid' } },
        lists: {
          User: list({ access: allowAll, fields: { name: text() } }),
        },
      },
    })
    test(
      'searching for uppercased uuid works',
      runner(async ({ context }) => {
        const { id } = (await context.db.User.createOne({
          data: { name: 'something' },
          select: { id: true },
        })) as { id: string }
        const { id: fromFound } = await query(context).user<{ id: string }>({
          where: { id: id.toUpperCase() },
          query: 'id',
        })
        // it returns lower-cased
        expect(fromFound).toBe(id)
      })
    )
  }
})
