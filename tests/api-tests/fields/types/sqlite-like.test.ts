import { describe, expect, test } from 'vitest'
import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { relationship, text } from '@keystone-6/core/fields'
import { setupTestRunner } from '@keystone-6/api-tests/test-runner'
import {
  markSqliteLikePattern,
  rewriteSqliteLikeQuery,
} from '../../../../packages/core/src/lib/sqlite-like.ts'
import { dbProvider } from '../../utils.ts'
import { query } from '../../run-field.ts'

describe('SQLite literal LIKE query transformation', () => {
  test('escapes marked placeholders without changing unmarked or unrelated parameters', () => {
    const original = {
      sql: "SELECT `has?` FROM `Post` WHERE `id` = ? AND `title` LIKE ('%' || ? || '%') /* ? */ AND `title` NOT LIKE (? || '%') AND `title` LIKE ('%' || ?)",
      args: ['id', markSqliteLikePattern('50%'), markSqliteLikePattern('v_'), 'a%'],
      argTypes: [],
    }
    const actual = rewriteSqliteLikeQuery(original)
    expect(actual.sql).toBe(
      "SELECT `has?` FROM `Post` WHERE `id` = ? AND `title` LIKE ('%' || ? || '%') ESCAPE '\\' /* ? */ AND `title` NOT LIKE (? || '%') ESCAPE '\\' AND `title` LIKE ('%' || ?)"
    )
    expect(actual.args).toEqual(['id', '50\\%', 'v\\_', 'a%'])
    expect(original.args[1]).not.toBe(actual.args[1])
  })

  test('leaves normal and raw Prisma patterns unchanged', () => {
    const original = {
      sql: "SELECT 1 WHERE 'ab' LIKE ('%' || ? || '%')",
      args: ['%'],
      argTypes: [],
    }
    expect(rewriteSqliteLikeQuery(original)).toBe(original)
  })

  test('fails instead of silently broadening a filter with unsupported SQL', () => {
    expect(() =>
      rewriteSqliteLikeQuery({
        sql: 'SELECT 1 WHERE title LIKE ?',
        args: [markSqliteLikePattern('%')],
        argTypes: [],
      })
    ).toThrow('Unsupported Prisma SQLite LIKE expression')
  })
})

if (dbProvider === 'sqlite') {
  const runner = setupTestRunner({
    config: {
      lists: {
        Post: list({
          access: {
            operation: allowAll,
            filter: {
              query: () => ({ title: { not: { contains: 'private_' } } }),
              delete: () => ({ title: { not: { contains: 'private_' } } }),
            },
          },
          fields: { title: text() },
        }),
        Category: list({
          access: allowAll,
          fields: { posts: relationship({ ref: 'Post', many: true }) },
        }),
      },
    },
  })

  test(
    'literal filters work for counts, relationships, access control and transactions without changing raw Prisma queries',
    runner(async ({ context }) => {
      const [hidden, visible] = await context.db.Post.createMany({
        data: [{ title: 'private_x' }, { title: 'privateXx' }, { title: 'ordinary' }],
        select: { id: true },
      })
      await context.sudo().db.Category.createMany({
        data: [
          { posts: { connect: [{ id: hidden.id }] } },
          { posts: { connect: [{ id: visible.id }] } },
        ],
      })

      expect(await context.db.Post.count({ where: { title: { contains: 'private' } } })).toBe(1)
      expect(
        await context.sudo().db.Post.count({ where: { title: { contains: 'private_' } } })
      ).toBe(1)
      expect(await context.db.Post.count({ where: { title: { contains: 'private_' } } })).toBe(0)
      expect(
        await query(context.sudo()).categories({
          where: { posts: { some: { title: { contains: '_' } } } },
          query: 'id',
        })
      ).toHaveLength(1)
      expect(
        await query(context).categories({
          where: { posts: { some: { title: { contains: '_' } } } },
          query: 'id',
        })
      ).toHaveLength(0)
      await expect(
        context.db.Post.deleteOne({ where: { id: hidden.id.toString() } })
      ).rejects.toThrow()
      expect(await context.sudo().db.Post.count()).toBe(3)

      await context.transaction(async transaction => {
        expect(
          await transaction.sudo().db.Post.count({ where: { title: { contains: 'private_' } } })
        ).toBe(1)
      })

      expect(
        await context.prisma.post.findMany({ where: { title: { contains: 'private_' } } })
      ).toHaveLength(2)
      expect(
        await context.prisma
          .$queryRaw`SELECT title FROM Post WHERE title LIKE ('%' || ${'private_'} || '%')`
      ).toHaveLength(2)
    })
  )
}
