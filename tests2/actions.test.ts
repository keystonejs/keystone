import assert from 'node:assert'
import { after, describe, test } from 'node:test'

import { action, g, list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { text } from '@keystone-6/core/fields'
import {
  type AdminMetaQuery,
  adminMetaQuery,
} from '../packages/core/src/admin-ui/admin-meta-graphql.ts'
import { dbProvider, setupTestEnv } from './utils.ts'

const config = {
  lists: {
    Post: list({
      access: allowAll,
      fields: {
        title: text(),
      },
      actions: {
        publish: action({
          access: allowAll,
          args: {
            title: {
              graphql: g.arg({ type: g.nonNull(g.String) }),
              ui: {
                source: { itemField: 'title' },
              },
            },
          },
          ui: {
            label: 'Publish',
          },
          async resolve({ where, args: { title } }, context) {
            return context.db.Post.updateOne({
              where,
              data: {
                title,
              },
            })
          },
        }),
        preview: action({
          access: allowAll,
          graphql: { omit: { many: true }, plural: 'previewSelectedPosts' },
          ui: { label: 'Preview', listView: { actionMode: 'enabled' } },
          resolve: ({ where }, context) => context.db.Post.findOne({ where }),
        }),
        review: action({
          access: allowAll,
          graphql: { omit: { one: true }, singular: 'reviewDraft' },
          ui: { label: 'Review', itemView: { actionMode: 'enabled' } },
          resolve: ({ where }, context) => context.db.Post.findOne({ where }),
        }),
      },
    }),
  },
} as const

describe(`actions (${dbProvider})`, () => {
  const result = setupTestEnv(config)

  after(async () => {
    await (await result).disconnect()
  })

  test('generates action argument schema and admin meta', async () => {
    const { artifacts, connect, context } = await result
    await connect()

    assert.match(
      artifacts.graphql,
      /publishPost\(where: PostWhereUniqueInput!, title: String!\): Post/
    )
    assert.match(
      artifacts.graphql,
      /input PublishPostArgs \{\n  where: PostWhereUniqueInput!\n  title: String!\n\}/
    )

    const adminMeta = (await context.graphql.run({ query: adminMetaQuery })) as any
    const actions = adminMeta.keystone.adminMeta.lists[0].actions
    assert.deepEqual(actions.find((action: any) => action.key === 'publish').graphql.arguments, [
      { name: 'title', type: 'String!', source: { itemField: 'title' } },
    ])
  })

  test('passes action arguments to single and many resolvers', async () => {
    const { connect, context } = await result
    await connect()

    const first = await context.db.Post.createOne({
      data: { title: 'Draft' },
      select: { id: true, title: true },
    })
    const single = await context.graphql.raw({
      query: `
        mutation ($id: ID!) {
          publishPost(where: { id: $id }, title: "Published") {
            id
            title
          }
        }
      `,
      variables: { id: first.id },
    })
    assert.equal(single.errors, undefined)
    assert.deepEqual((single.data as any).publishPost, {
      id: first.id,
      title: 'Published',
    })

    const second = await context.db.Post.createOne({
      data: { title: 'Second' },
      select: { id: true },
    })
    const many = await context.graphql.raw({
      query: `
        mutation ($id: ID!) {
          publishPosts(data: [{ where: { id: $id }, title: "Published many" }]) {
            id
            title
          }
        }
      `,
      variables: { id: second.id },
    })
    assert.equal(many.errors, undefined)
    assert.deepEqual((many.data as any).publishPosts, [
      {
        id: second.id,
        title: 'Published many',
      },
    ])
  })

  test('omits bulk preview from the public schema and list view but keeps single preview', async () => {
    const { artifacts, connect, context } = await result
    await connect()

    assert.doesNotMatch(artifacts.graphql, /previewSelectedPosts|PreviewPostArgs/)
    assert.ok(context.internal().graphql.schema.getMutationType()?.getFields().previewSelectedPosts)

    const post = await context.db.Post.createOne({ data: { title: 'Draft' } })
    const data = await context.graphql.run({
      query: 'mutation ($id: ID!) { previewPost(where: { id: $id }) { title } }',
      variables: { id: post.id },
    })
    assert.deepEqual(data, { previewPost: { title: 'Draft' } })

    const { keystone } = (await context.graphql.run({ query: adminMetaQuery })) as AdminMetaQuery
    const preview = keystone.adminMeta.lists[0].actions.find(action => action.key === 'preview')
    assert.ok(preview)
    assert.deepEqual(preview.graphql.names, { one: 'previewPost', many: null })
    assert.equal(preview.listView.actionMode, 'hidden')
    assert.equal(preview.itemView.actionMode, 'enabled')
  })

  test('omits single review but lets the list view run bulk review with its named input', async () => {
    const { connect, context } = await result
    await connect()
    const { schema } = context.graphql
    assert.equal(schema.getMutationType()!.getFields().reviewDraft, undefined)
    assert.ok(context.internal().graphql.schema.getMutationType()!.getFields().reviewDraft)

    const { keystone } = (await context.graphql.run({ query: adminMetaQuery })) as AdminMetaQuery
    const review = keystone.adminMeta.lists[0].actions.find(action => action.key === 'review')
    assert.ok(review)
    assert.equal(review.itemView.actionMode, 'hidden')
    assert.equal(review.listView.actionMode, 'enabled')
    assert.deepEqual(review.graphql.names, { one: 'reviewDraft', many: 'reviewPosts' })

    const post = await context.db.Post.createOne({ data: { title: 'Draft' } })
    const data = await context.graphql.run({
      query: 'mutation ($data: [ReviewDraftArgs!]!) { reviewPosts(data: $data) { title } }',
      variables: { data: [{ where: { id: post.id } }] },
    })
    assert.deepEqual(data, { reviewPosts: [{ title: 'Draft' }] })
  })

  test('keeps both audit mutations internal when the public API is read-only', async t => {
    const { artifacts, context, disconnect } = await setupTestEnv({
      lists: {
        Post: list({
          access: allowAll,
          fields: { title: text() },
          graphql: { omit: { create: true, update: true, delete: true } },
          actions: {
            audit: action({
              access: allowAll,
              graphql: { omit: { one: true, many: true } },
              ui: { label: 'Audit' },
              resolve: () => null,
            }),
          },
        }),
      },
    })
    t.after(disconnect)
    assert.doesNotMatch(artifacts.graphql, /auditPost|AuditPostArgs/)
    assert.deepEqual(await context.graphql.run({ query: '{ postsCount }' }), { postsCount: 0 })
    const { keystone } = (await context.graphql.run({ query: adminMetaQuery })) as AdminMetaQuery
    assert.ok(!keystone.adminMeta.lists[0].actions.some(action => action.key === 'audit'))

    const audits = await context.internal().graphql.run({
      query: `mutation {
        auditPost(where: { id: "a" }) { id }
        auditPosts(data: [{ where: { id: "b" } }]) { id }
      }`,
    })
    assert.deepEqual(audits, { auditPost: null, auditPosts: [null] })
  })
})
