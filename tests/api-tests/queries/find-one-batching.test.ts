import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { bigInt, bytes, checkbox, json, text, timestamp } from '@keystone-6/core/fields'
import type { BaseListTypeInfo, FieldTypeFunc, KeystoneContext } from '@keystone-6/core/types'
import { expect, test, vi } from 'vitest'
import { setupTestRunner } from '../test-runner.ts'
import { dbProvider, prismaClientOptions } from '../utils.ts'

const prismaCalls: { model: string; operation: string; args: any }[] = []
let findManyError: Error | undefined
let slowAliasLookup: Promise<void> | undefined
const accessChecks: ('operation' | 'list filter' | 'slug filter')[] = []
const checkingRequiredEntry = new WeakSet<KeystoneContext>()
type Session = {
  canRead?: boolean
  canFilterSlug?: boolean
  visible?: boolean
  requiredEntrySlug?: string
}

async function operationAccess({
  context,
  session,
}: {
  context: KeystoneContext
  session?: Session
}) {
  accessChecks.push('operation')
  if (session?.canRead === false) return false

  const slug = session?.requiredEntrySlug
  if (!slug || checkingRequiredEntry.has(context)) return true

  checkingRequiredEntry.add(context)
  try {
    return (await context.db.Entry.findOne({ where: { slug }, select: {} })) !== null
  } finally {
    checkingRequiredEntry.delete(context)
  }
}

function observePrismaQueries(client: any) {
  return client.$extends({
    query: {
      $allModels: {
        $allOperations({ model, operation, args, query }: any) {
          if (operation === 'findFirst' || operation === 'findMany') {
            prismaCalls.push({ model, operation, args })
          }
          if (operation === 'findMany' && findManyError) throw findManyError
          return query(args)
        },
      },
    },
  })
}

const asyncAlias: FieldTypeFunc<BaseListTypeInfo> = meta => {
  const field = text({ isIndexed: 'unique', db: { isNullable: true } })(meta)
  return {
    ...field,
    input: {
      ...field.input,
      uniqueWhere: {
        ...field.input!.uniqueWhere!,
        async resolve(value) {
          if (typeof value !== 'string') throw new TypeError('Expected an alias string')
          if (value === 'slow') await slowAliasLookup
          return value.trim()
        },
      },
    },
  }
}

const runner = setupTestRunner({
  config: {
    db: {
      batch: { one: true },
      extendPrismaClient: observePrismaQueries,
    },
    lists: {
      Entry: list({
        access: {
          operation: {
            query: operationAccess,
            create: allowAll,
            update: allowAll,
            delete: allowAll,
          },
          filter: {
            query({ session }: { session?: Session }) {
              accessChecks.push('list filter')
              return { visible: { equals: session?.visible ?? true } }
            },
          },
        },
        fields: {
          slug: text({
            isIndexed: 'unique',
            access: {
              read: {
                item: allowAll,
                filter({ session }: { session?: Session }) {
                  accessChecks.push('slug filter')
                  return session?.canFilterSlug !== false
                },
                order: allowAll,
              },
            },
          }),
          alias: asyncAlias,
          title: text(),
          visible: checkbox(),
          metadata: json(),
          payload: bytes(),
          createdAt: timestamp(),
        },
      }),
      Unbatched: list({
        access: allowAll,
        db: { batch: { one: false } },
        fields: { slug: text({ isIndexed: 'unique' }) },
      }),
      NumericEntry: list({
        access: allowAll,
        db: { idField: { kind: 'autoincrement', type: 'Int' } },
        fields: { externalId: bigInt({ isIndexed: 'unique' }) },
      }),
    },
  },
})

test(
  'merges projections per lookup and batches rows with matching merged projections',
  runner(async ({ context }) => {
    const [first, second] = await context.db.Entry.createMany({
      data: [
        { slug: 'first', title: 'First entry', visible: true },
        { slug: 'second', title: 'Second entry', visible: true },
        { slug: 'hidden', title: 'Hidden entry', visible: false },
      ],
    })
    prismaCalls.length = 0
    accessChecks.length = 0

    const results = await Promise.all([
      context.graphql.run({
        query: `{
          first: entry(where: { slug: "first" }) { title }
          second: entry(where: { slug: "second" }) { visible title }
        }`,
      }),
      context.db.Entry.findOne({ where: { slug: 'first' }, select: { visible: true } }),
      context.db.Entry.findOne({
        where: { slug: 'second' },
        select: { slug: true, title: true, visible: true },
      }),
      context.db.Entry.findOne({ where: { slug: 'hidden' } }),
      context.db.Entry.findOne({ where: { slug: 'missing-full' } }),
      context.db.Entry.findOne({ where: { slug: 'missing' }, select: { title: true } }),
      context.db.Entry.findOne({ where: { id: first.id.toString() }, select: { slug: true } }),
      context.db.Entry.findOne({ where: { id: second.id.toString() }, select: { slug: true } }),
    ])

    expect(results).toEqual([
      { first: { title: 'First entry' }, second: { visible: true, title: 'Second entry' } },
      { id: first.id, visible: true },
      { id: second.id, slug: 'second', title: 'Second entry', visible: true },
      null,
      null,
      null,
      { id: first.id, slug: 'first' },
      { id: second.id, slug: 'second' },
    ])
    expect(accessChecks.filter(check => check === 'operation')).toHaveLength(1)
    expect(accessChecks.filter(check => check === 'list filter')).toHaveLength(1)
    expect(accessChecks.filter(check => check === 'slug filter')).toHaveLength(1)
    expect(accessChecks.indexOf('operation')).toBeLessThan(accessChecks.indexOf('list filter'))
    expect(accessChecks.indexOf('list filter')).toBeLessThan(accessChecks.indexOf('slug filter'))
    expect(
      prismaCalls.map(({ operation, args }) => ({
        operation,
        where: args.where.AND[0],
        select: args.select,
      }))
    ).toEqual(
      expect.arrayContaining([
        {
          operation: 'findMany',
          where: { slug: { in: ['first', 'second'] } },
          select: { id: true, slug: true, title: true, visible: true },
        },
        {
          operation: 'findMany',
          where: { slug: { in: ['hidden', 'missing-full'] } },
          select: undefined,
        },
        {
          operation: 'findFirst',
          where: { slug: { equals: 'missing' } },
          select: { id: true, title: true },
        },
        {
          operation: 'findMany',
          where: { id: { in: [first.id, second.id] } },
          select: { id: true, slug: true },
        },
      ])
    )
    expect(prismaCalls).toHaveLength(4)
  })
)

test(
  'batches async value resolutions that finish together without waiting for a slower one',
  runner(async ({ context }) => {
    const [first, second, third] = await context.db.Entry.createMany({
      data: [
        { slug: 'first', alias: 'first', visible: true },
        { slug: 'second', alias: 'second', visible: true },
        { slug: 'third', alias: 'slow', visible: true },
      ],
    })
    prismaCalls.length = 0

    const release = Promise.withResolvers<void>()
    slowAliasLookup = release.promise
    const results = Promise.all(
      ['slow', ' first ', ' second '].map(alias =>
        context.db.Entry.findOne({ where: { alias }, select: {} })
      )
    )
    try {
      await vi.waitFor(() => {
        expect(prismaCalls.map(({ operation, args }) => [operation, args.where.AND[0]])).toEqual([
          ['findMany', { alias: { in: ['first', 'second'] } }],
        ])
      })
    } finally {
      release.resolve()
      slowAliasLookup = undefined
      await results
    }
    expect(await results).toEqual([{ id: third.id }, { id: first.id }, { id: second.id }])
    expect(prismaCalls.map(call => call.operation)).toEqual(['findMany', 'findFirst'])
  })
)

test(
  'looks up Int and BigInt keys individually',
  runner(async ({ context }) => {
    const [first, second] = await context.db.NumericEntry.createMany({
      data: [{ externalId: 10n }, { externalId: 20n }],
    })
    prismaCalls.length = 0

    await expect(
      Promise.all([
        context.db.NumericEntry.findOne({ where: { id: first.id.toString() } }),
        context.db.NumericEntry.findOne({ where: { id: second.id.toString() } }),
        context.db.NumericEntry.findOne({ where: { externalId: 10n } }),
        context.db.NumericEntry.findOne({ where: { externalId: 20n } }),
      ])
    ).resolves.toEqual([first, second, first, second])
    expect(prismaCalls.map(call => call.operation)).toEqual(Array(4).fill('findFirst'))
  })
)

test(
  'merges full and partial reads of the same row and returns independent values',
  runner(async ({ context }) => {
    const createdAt = '2026-01-01T00:00:00.000Z'
    const metadata = { labels: [{ name: 'original' }] }
    await context.db.Entry.createOne({
      data: { slug: 'entry', visible: true, metadata, payload: '0102', createdAt },
    })
    prismaCalls.length = 0

    const where = { slug: 'entry' }
    const [selected, first, second] = await Promise.all([
      context.db.Entry.findOne({
        where,
        select: { metadata: true, payload: true, createdAt: true },
      }),
      context.db.Entry.findOne({ where }),
      context.db.Entry.findOne({ where }),
    ])

    if (!first) throw new Error('Expected the first lookup to return an item')
    expect(first).not.toBe(second)
    const firstMetadata = first.metadata as typeof metadata
    const firstPayload = first.payload as Uint8Array
    const firstCreatedAt = first.createdAt as Date
    firstMetadata.labels[0].name = 'changed'
    firstPayload[0] = 99
    firstCreatedAt.setUTCFullYear(2030)
    const expected = {
      id: first.id,
      metadata,
      payload: Uint8Array.of(1, 2),
      createdAt: new Date(createdAt),
    }
    expect(second).toMatchObject({ ...expected, slug: 'entry' })
    expect(selected).toEqual(expected)
    expect(prismaCalls.map(({ operation, args }) => ({ operation, select: args.select }))).toEqual([
      { operation: 'findMany', select: undefined },
    ])
  })
)

test(
  'reports the batch error to its lookups while other projections still resolve',
  runner(async ({ context }) => {
    prismaCalls.length = 0
    findManyError = new Error('batch query failed')
    try {
      const results = await Promise.allSettled([
        context.db.Entry.findOne({ where: { slug: 'first' }, select: {} }),
        context.db.Entry.findOne({ where: { slug: 'second' }, select: {} }),
        context.db.Entry.findOne({ where: { slug: 'third' }, select: { title: true } }),
      ])
      expect(results).toEqual([
        ...Array(2).fill({
          status: 'rejected',
          reason: expect.objectContaining({ message: 'batch query failed' }),
        }),
        { status: 'fulfilled', value: null },
      ])
      expect(prismaCalls.map(call => call.operation).sort()).toEqual(['findFirst', 'findMany'])
    } finally {
      findManyError = undefined
    }
  })
)

test(
  'keeps context access isolated and skips multiple unique fields',
  runner(async ({ context }) => {
    const { id } = await context.db.Entry.createOne({
      data: { slug: 'entry', visible: true },
    })
    prismaCalls.length = 0
    accessChecks.length = 0

    expect(
      await Promise.all([
        context.db.Entry.findOne({ where: { slug: 'entry' }, select: {} }),
        context.db.Entry.findOne({ where: { slug: 'entry' }, select: {} }),
        context.withSession({ visible: false }).db.Entry.findOne({
          where: { slug: 'entry' },
          select: {},
        }),
        context.db.Entry.findOne({ where: { slug: 'entry', id: 'missing' }, select: {} }),
        context.db.Entry.findOne({ where: { slug: 'entry', id: id.toString() }, select: {} }),
        context.db.Unbatched.findOne({ where: { slug: 'first' } }),
        context.db.Unbatched.findOne({ where: { slug: 'second' } }),
      ])
    ).toEqual([{ id }, { id }, null, null, { id }, null, null])
    expect(accessChecks.filter(check => check === 'list filter')).toHaveLength(2)
    expect(prismaCalls.map(call => call.operation).sort()).toEqual([
      ...Array(5).fill('findFirst'),
      'findMany',
    ])
  })
)

test(
  'lets access callbacks await a lookup on the same field',
  runner(async ({ context }) => {
    const [entry] = await context.db.Entry.createMany({
      data: [
        { slug: 'entry', visible: true },
        { slug: 'required-entry', visible: true },
      ],
    })
    const permitted = context.withSession({ requiredEntrySlug: 'required-entry' })
    const query = { where: { slug: 'entry' }, select: {} }
    const byId = { where: { id: entry.id.toString() }, select: {} }
    prismaCalls.length = 0
    accessChecks.length = 0

    expect(
      await Promise.all([
        permitted.db.Entry.findOne(query),
        permitted.db.Entry.findOne(query),
        permitted.db.Entry.findOne(byId),
      ])
    ).toEqual([{ id: entry.id }, { id: entry.id }, { id: entry.id }])
    expect(accessChecks.filter(check => check === 'operation')).toHaveLength(2)
    expect(prismaCalls[0].args.where.AND[0]).toEqual({ slug: { equals: 'required-entry' } })
    expect(prismaCalls.map(call => call.operation).sort()).toEqual([
      'findFirst',
      'findFirst',
      'findMany',
    ])

    await context.db.Entry.deleteOne({ where: { slug: 'required-entry' } })
    await expect(permitted.db.Entry.findOne(query)).resolves.toBeNull()
  })
)

test(
  'shares field checks but resolves each lookup separately after list access succeeds',
  runner(async ({ context }) => {
    const { id } = await context.db.Entry.createOne({
      data: { slug: 'entry', visible: true },
    })
    const denied = context.withSession({ canRead: false })
    prismaCalls.length = 0
    accessChecks.length = 0

    await expect(
      Promise.all([
        denied.db.Entry.findOne({ where: { slug: null } }),
        denied.db.Entry.findOne({ where: { slug: 'entry' } }),
      ])
    ).resolves.toEqual([null, null])
    expect(accessChecks).toEqual(['operation'])
    expect(prismaCalls).toEqual([])

    const query = { where: { slug: 'entry' }, select: {} }
    const fieldDenied = context.withSession({ canFilterSlug: false })
    accessChecks.length = 0
    const fieldDeniedResults = await Promise.allSettled([
      fieldDenied.db.Entry.findOne({ where: { slug: 'other' } }),
      fieldDenied.db.Entry.findOne(query),
    ])
    expect(fieldDeniedResults).toEqual(
      Array(2).fill({
        status: 'rejected',
        reason: expect.objectContaining({
          extensions: expect.objectContaining({ code: 'KS_ACCESS_DENIED' }),
        }),
      })
    )
    expect(accessChecks).toEqual(['operation', 'list filter', 'slug filter'])
    expect(prismaCalls).toEqual([])

    accessChecks.length = 0
    expect(
      await Promise.allSettled([
        context.db.Entry.findOne({ where: { slug: null } }),
        context.db.Entry.findOne(query),
      ])
    ).toEqual([
      {
        status: 'rejected',
        reason: expect.objectContaining({
          extensions: expect.objectContaining({ code: 'KS_USER_INPUT_ERROR' }),
        }),
      },
      { status: 'fulfilled', value: { id } },
    ])
    expect(accessChecks).toEqual(['operation', 'list filter', 'slug filter'])
  })
)

const citextSchema = 'find_one_citext'
const citextRunner = setupTestRunner({
  identifier: citextSchema,
  config: {
    db: {
      extendPrismaClient: observePrismaQueries,
      prismaClientOptions(url) {
        const parsed = new URL(url)
        // PostgreSQL must also see the schema's citext equality operator at query time.
        parsed.searchParams.set('options', `-c search_path=${citextSchema},public`)
        return prismaClientOptions(parsed.toString())
      },
    },
    lists: {
      Entry: list({
        access: allowAll,
        db: { batch: { one: true } },
        fields: {
          slug: text({ isIndexed: 'unique' }),
          handle: text({ isIndexed: 'unique', db: { nativeType: 'Citext' } }),
        },
      }),
    },
  },
})

test.skipIf(dbProvider !== 'postgresql')(
  'a list can opt in, with PostgreSQL Citext lookups evaluated individually',
  async () => {
    const adapter = await prismaClientOptions(process.env.DATABASE_URL!).adapter.connect()
    try {
      await adapter.executeScript(`CREATE SCHEMA IF NOT EXISTS ${citextSchema}`)
      await adapter.executeScript(
        `CREATE EXTENSION IF NOT EXISTS citext WITH SCHEMA ${citextSchema}`
      )
    } finally {
      await adapter.dispose()
    }

    await citextRunner(async ({ context }) => {
      const item = await context.db.Entry.createOne({
        data: { slug: 'binary', handle: 'MixedCase' },
      })
      prismaCalls.length = 0
      expect(
        await Promise.all([
          context.db.Entry.findOne({ where: { slug: 'binary' } }),
          context.db.Entry.findOne({ where: { slug: 'missing' } }),
          context.db.Entry.findOne({ where: { handle: 'mixedcase' } }),
          context.db.Entry.findOne({ where: { handle: 'MIXEDCASE' } }),
        ])
      ).toEqual([item, null, item, item])
      expect(prismaCalls.map(call => call.operation).sort()).toEqual([
        'findFirst',
        'findFirst',
        'findMany',
      ])
    })()
  }
)
