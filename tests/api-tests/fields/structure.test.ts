import { expect, test } from 'vitest'
import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { structure } from '@keystone-6/fields-document'
import { fields } from '@keystone-6/fields-document/component-blocks'
import { setupTestRunner } from '../test-runner.ts'

const runner = setupTestRunner({
  config: {
    lists: {
      Post: list({
        access: allowAll,
        fields: {
          meta: structure({
            schema: fields.conditional(
              fields.select({
                label: 'Kind',
                options: [
                  { label: 'A', value: 'a' },
                  { label: 'B', value: 'b' },
                ],
                defaultValue: 'a',
              }),
              {
                a: fields.object({ title: fields.text({ label: 'Title' }) }),
                b: fields.object({
                  title: fields.text({ label: 'Title' }),
                  level: fields.select({
                    label: 'Level',
                    options: [
                      { label: 'Low', value: 'lo' },
                      { label: 'High', value: 'hi' },
                    ],
                    defaultValue: 'lo',
                  }),
                  tags: fields.array(fields.text({ label: 'Tag' })),
                  details: fields.object({
                    note: fields.text({ label: 'Note', defaultValue: 'none' }),
                    flags: fields.array(fields.text({ label: 'Flag' })),
                  }),
                }),
              }
            ),
          }),
        },
      }),
    },
  },
})

const branchBDefaults = {
  title: 'changed',
  level: 'lo',
  tags: [],
  details: { note: 'none', flags: [] },
}

async function createPost(context: any, meta: string) {
  const created = await context.graphql.raw({
    query: `mutation { createPost(data: { meta: ${meta} }) { id } }`,
  })
  expect(created.errors).toBeUndefined()
  return created.data.createPost.id
}

async function updatePost(context: any, id: string, meta: string) {
  return context.graphql.raw({
    query: `mutation($id: ID!) { updatePost(where: { id: $id }, data: { meta: ${meta} }) { id } }`,
    variables: { id },
  })
}

async function readMeta(context: any, id: string) {
  const read = await context.graphql.raw({
    query: `query($id: ID!) { post(where: { id: $id }) {
      meta { json structure { ... on PostMetaB { value { title level tags details { note flags } } } } }
    } }`,
    variables: { id },
  })
  expect(read.errors).toBeUndefined()
  return read.data.post.meta.json
}

test(
  'partial create fills branch defaults',
  runner(async ({ context }) => {
    const id = await createPost(context, '{ b: { title: "changed" } }')
    expect(await readMeta(context, id)).toEqual({ discriminant: 'b', value: branchBDefaults })
  })
)

test(
  'partial branch switch fills omitted defaults',
  runner(async ({ context }) => {
    const id = await createPost(context, '{ a: { title: "original" } }')
    const update = await updatePost(context, id, '{ b: { title: "changed" } }')
    expect(update.errors).toBeUndefined()
    expect(await readMeta(context, id)).toEqual({ discriminant: 'b', value: branchBDefaults })
  })
)

test(
  'explicit values win over defaults on a partial branch switch',
  runner(async ({ context }) => {
    const id = await createPost(context, '{ a: { title: "original" } }')
    const update = await updatePost(
      context,
      id,
      '{ b: { title: "changed", level: "hi", details: { flags: ["x"] } } }'
    )
    expect(update.errors).toBeUndefined()
    expect(await readMeta(context, id)).toEqual({
      discriminant: 'b',
      value: {
        ...branchBDefaults,
        level: 'hi',
        details: { note: 'none', flags: ['x'] },
      },
    })
  })
)

test(
  'full branch switch stores the given values',
  runner(async ({ context }) => {
    const id = await createPost(context, '{ a: { title: "original" } }')
    const update = await updatePost(
      context,
      id,
      '{ b: { title: "changed", level: "hi", tags: ["kept"], details: { note: "n", flags: ["f"] } } }'
    )
    expect(update.errors).toBeUndefined()
    expect(await readMeta(context, id)).toEqual({
      discriminant: 'b',
      value: {
        title: 'changed',
        level: 'hi',
        tags: ['kept'],
        details: { note: 'n', flags: ['f'] },
      },
    })
  })
)

test(
  'same branch partial update preserves omitted values',
  runner(async ({ context }) => {
    const id = await createPost(
      context,
      '{ b: { title: "original", level: "hi", tags: ["kept"], details: { note: "n", flags: ["f"] } } }'
    )
    const update = await updatePost(context, id, '{ b: { title: "changed" } }')
    expect(update.errors).toBeUndefined()
    expect(await readMeta(context, id)).toEqual({
      discriminant: 'b',
      value: {
        title: 'changed',
        level: 'hi',
        tags: ['kept'],
        details: { note: 'n', flags: ['f'] },
      },
    })
  })
)

test(
  'null branch value is rejected and the stored value is unchanged',
  runner(async ({ context }) => {
    const id = await createPost(context, '{ a: { title: "original" } }')
    const update = await updatePost(context, id, '{ b: null }')
    expect(update.errors).toBeDefined()
    const read = await context.graphql.raw({
      query: `query($id: ID!) { post(where: { id: $id }) { meta { json } } }`,
      variables: { id },
    })
    expect(read.errors).toBeUndefined()
    expect((read.data as any).post.meta.json).toEqual({
      discriminant: 'a',
      value: { title: 'original' },
    })
  })
)
