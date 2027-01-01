import { describe, expect, test } from 'vitest'
import { text } from '@keystone-6/core/fields'
import { document, structure } from '@keystone-6/fields-document'
import { list } from '@keystone-6/core'
import { component, fields } from '@keystone-6/fields-document/component-blocks'
import { query } from '../../run-field.ts'

type PostDocument = { content: { document: unknown } }
import { allowAll } from '@keystone-6/core/access'

import { setupTestEnv, setupTestRunner } from '../../test-runner.ts'
import { type ContextFromRunner, expectInternalServerError } from '../../utils.ts'

const runner = setupTestRunner({
  serve: true,
  config: {
    lists: {
      Post: list({
        access: allowAll,
        fields: {
          authors: structure({
            schema: fields.relationship({
              listKey: 'Author',
              label: 'Authors',
              many: true,
              selection: 'id name',
            }),
          }),
          content: document({
            relationships: {
              mention: {
                listKey: 'Author',
                label: 'Mention',
                selection: 'id name',
              },
            },
          }),
        },
      }),
      Author: list({
        access: {
          operation: allowAll,
          filter: { query: () => ({ name: { not: { equals: 'Charlie' } } }) },
        },
        fields: {
          name: text(),
          bio: document({
            relationships: {
              mention: {
                listKey: 'Author',
                label: 'Mention',
                // selection: INTENTIONALLY LEFT BLANK
              },
            },
          }),
          badBio: document({
            relationships: {
              mention: {
                listKey: 'Author',
                label: 'Mention',
                selection: 'id notafield',
              },
            },
          }),
        },
      }),
    },
  },
})

const initData = async ({ context }: { context: ContextFromRunner<typeof runner> }) => {
  const alice = await context.db.Author.createOne({ data: { name: 'Alice' }, select: { id: true } })
  const bob = await context.db.Author.createOne({
    data: {
      name: 'Bob',
      bio: [
        {
          type: 'paragraph',
          children: [
            { text: '' },
            {
              type: 'relationship',
              data: { id: alice.id } as T,
              relationship: 'mention',
              children: [{ text: '' }],
            },
            { text: '' },
          ],
        },
      ],
    },
    select: { id: true },
  })
  const charlie = await context.db.Author.createOne({
    data: { name: 'Charlie' },
    select: { id: true },
  })
  const bio = [
    {
      type: 'paragraph',
      children: [
        { text: '' },
        {
          type: 'relationship',
          data: { id: alice.id } as T,
          relationship: 'mention',
          children: [{ text: '' }],
        },
        { text: '' },
      ],
    },
    {
      type: 'paragraph',
      children: [
        { text: '' },
        {
          type: 'relationship',
          data: { id: charlie.id } as T,
          relationship: 'mention',
          children: [{ text: '' }],
        },
        { text: '' },
      ],
    },
  ]
  const dave = await context.db.Author.createOne({
    data: { name: 'Dave', bio },
    select: { id: true },
  })
  type T = { id: string; label?: string; data?: Record<string, any> | null }
  const content = [
    {
      type: 'paragraph',
      children: [
        { text: '' },
        {
          type: 'relationship',
          data: { id: alice.id } as T,
          relationship: 'mention',
          children: [{ text: '' }],
        },
        { text: '' },
      ],
    },
    {
      type: 'paragraph',
      children: [
        { text: '' },
        {
          type: 'relationship',
          data: { id: bob.id } as T,
          relationship: 'mention',
          children: [{ text: '' }],
        },
        { text: '' },
      ],
    },
    {
      type: 'paragraph',
      children: [
        { text: '' },
        {
          type: 'relationship',
          data: { id: charlie.id } as T,
          relationship: 'mention',
          children: [{ text: '' }],
        },
        { text: '' },
      ],
    },
    {
      type: 'paragraph',
      children: [
        { text: '' },
        {
          type: 'relationship',
          data: null,
          relationship: 'mention',
          children: [{ text: '' }],
        },
        { text: '' },
      ],
    },
  ]
  const post = await context.db.Post.createOne({ data: { content }, select: { id: true } })
  return { alice, bob, charlie, dave, post, content, bio }
}

describe('Document field type', () => {
  test(
    'hydrateRelationships default',
    runner(async ({ context }) => {
      const { post, content } = await initData({ context })

      const _post = await query(context).post<PostDocument>({
        where: { id: post.id.toString() },
        query: 'content { document }',
      })
      expect(_post.content.document).toEqual(content)
    })
  )

  test(
    'hydrateRelationships: false',
    runner(async ({ context }) => {
      const { post, content } = await initData({ context })

      const _post = await query(context).post<PostDocument>({
        where: { id: post.id.toString() },
        query: 'content { document(hydrateRelationships: false) }',
      })
      expect(_post.content.document).toEqual(content)
    })
  )

  test(
    'hydrateRelationships: true',
    runner(async ({ context }) => {
      const { alice, bob, charlie, post, content } = await initData({ context })

      const _post = await query(context).post<PostDocument>({
        where: { id: post.id.toString() },
        query: 'content { document(hydrateRelationships: true) }',
      })
      content[0].children[1].data = {
        id: alice.id.toString(),
        label: 'Alice',
        data: { id: alice.id, name: 'Alice' },
      }
      content[1].children[1].data = {
        id: bob.id.toString(),
        label: 'Bob',
        data: { id: bob.id, name: 'Bob' },
      }
      // Access denied on charlie;
      content[2].children[1].data = { id: charlie.id.toString() }
      expect(_post.content.document).toEqual(content)
    })
  )

  test(
    'hydrateRelationships: true - dangling reference',
    runner(async ({ context }) => {
      const { alice, bob, charlie, post, content } = await initData({ context })
      await context.db.Author.deleteOne({ where: { id: bob.id.toString() } })
      const _post = await query(context).post<PostDocument>({
        where: { id: post.id.toString() },
        query: 'content { document(hydrateRelationships: true) }',
      })
      content[0].children[1].data = {
        id: alice.id.toString(),
        label: 'Alice',
        data: { id: alice.id, name: 'Alice' },
      }
      // We expect the `data` field of the relationship to be undefined
      content[1].children[1].data = { id: bob.id.toString() }
      // Access denied on charlie;
      content[2].children[1].data = { id: charlie.id.toString() }
      expect(_post.content.document).toEqual(content)
    })
  )

  test(
    'hydrateRelationships: true - selection undefined',
    runner(async ({ context }) => {
      const { alice, charlie, dave, bio } = await initData({ context })

      const _dave = await query(context).author<{ bio: { document: unknown } }>({
        where: { id: dave.id.toString() },
        query: 'bio { document(hydrateRelationships: true) }',
      })

      // With no selection, we expect data to be an empty object
      bio[0].children[1].data = { id: alice.id.toString(), label: 'Alice', data: {} }
      // But still, and access-denied user will return data: undefined
      bio[1].children[1].data = { id: charlie.id.toString() }

      expect(_dave.bio.document).toEqual(bio)
    })
  )

  test(
    'hydrateRelationships: true - unreadable to-many references are kept',
    runner(async ({ context }) => {
      const { alice, bob, charlie } = await initData({ context })
      const post = await context.db.Post.createOne({
        data: {
          authors: [{ id: alice.id }, { id: charlie.id }, { id: bob.id }],
        },
        select: { id: true },
      })

      const _post = await query(context).post<{ authors: { json: unknown } }>({
        where: { id: post.id.toString() },
        query: 'authors { json(hydrateRelationships: true) }',
      })
      // Access denied on charlie; the reference is kept as { id } in place,
      // matching the to-one behaviour, instead of being dropped.
      expect(_post.authors.json).toEqual([
        { id: alice.id.toString(), label: 'Alice', data: { id: alice.id, name: 'Alice' } },
        { id: charlie.id.toString() },
        { id: bob.id.toString(), label: 'Bob', data: { id: bob.id, name: 'Bob' } },
      ])
    })
  )

  test(
    'hydrateRelationships: true - selection has bad fields',
    runner(async ({ context, gqlSuper }) => {
      const { alice } = await initData({ context })
      const badBob = await context.db.Author.createOne({
        data: {
          name: 'Bob',
          badBio: [
            {
              type: 'paragraph',
              children: [
                { text: '' },
                {
                  type: 'relationship',
                  relationship: 'mention',
                  data: { id: alice.id },
                  children: [{ text: '' }],
                },
                { text: '' },
              ],
            },
          ],
        },
        select: { id: true },
      })

      const { body } = await gqlSuper({
        query:
          'query ($id: ID!){ author(where: { id: $id }) { badBio { document(hydrateRelationships: true) } } }',
        variables: { id: badBob.id },
      })

      expect(body.data).toEqual({ author: { badBio: null } })
      expectInternalServerError(body.errors, [
        {
          path: ['author', 'badBio', 'document'],
          message: 'Cannot query field "notafield" on type "Author".',
        },
      ])
    })
  )
  test("an inline relationship to a list that doesn't exist throws an error", async () => {
    await expect(
      setupTestEnv({
        lists: {
          Post: list({
            access: allowAll,
            fields: {
              content: document({
                relationships: {
                  mention: {
                    listKey: 'Author',
                    label: 'Mention',
                    selection: 'id name',
                  },
                },
              }),
            },
          }),
        },
      })
    ).rejects.toMatchInlineSnapshot(
      `[Error: An inline relationship Mention (mention) in the field at Post.content has listKey set to "Author" but no list named "Author" exists.]`
    )
  })
  test("an relationship on a component block prop to a list that doesn't exist throws an error", async () => {
    await expect(
      setupTestEnv({
        lists: {
          Post: list({
            access: allowAll,
            fields: {
              content: document({
                componentBlocks: {
                  someBlock: component({
                    preview: () => null,
                    label: 'Some Block',
                    schema: {
                      something: fields.object({
                        blah: fields.conditional(fields.checkbox({ label: 'Some conditional' }), {
                          false: fields.empty(),
                          true: fields.relationship({
                            label: 'Some Relationship',
                            listKey: 'Author',
                          }),
                        }),
                      }),
                    },
                  }),
                },
              }),
            },
          }),
        },
      })
    ).rejects.toMatchInlineSnapshot(
      `[Error: Component block someBlock in Post.content: The relationship field at "object.something.object.blah.conditional.true" has the listKey "Author" but no list named "Author" exists.]`
    )
  })
})
