// docs:collapse-start
import { gWithContext, list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { text, virtual } from '@keystone-6/core/fields'
import type { Context, TypeInfo } from './generated/keystone/types.ts'

const g = gWithContext<Context>()
// docs:collapse-end

export const lists = {
  Post: list<TypeInfo['lists']['Post']>({
    access: allowAll,
    fields: {
      title: text({ validation: { isRequired: true } }),
      content: text({ ui: { displayMode: 'textarea' } }),
      // docs:highlight
      excerpt: virtual({
        field: g.itemField({
          select: { content: true },
          type: g.String,
          args: {
            length: g.arg({ type: g.nonNull(g.Int), defaultValue: 200 }),
          },
          resolve(item, { length }) {
            if (!item.content) return null
            if (item.content.length <= length) return item.content
            return item.content.slice(0, Math.max(0, length - 1)) + '…'
          },
        }),
        ui: { query: '(length: 80)' },
      }),
      counts: virtual({
        field: g.itemField({
          select: { content: true },
          type: g.object<{ words: number }>()({
            name: 'PostCounts',
            fields: { words: g.field({ type: g.Int }) },
          }),
          resolve(item) {
            return { words: item.content?.match(/\S+/g)?.length ?? 0 }
          },
        }),
        ui: { query: '{ words }' },
      }),
    },
  }),
}
