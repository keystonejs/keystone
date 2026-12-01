import { gWithContext, list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { text, virtual } from '@keystone-6/core/fields'
import type { Context, TypeInfo } from './generated/keystone/types.ts'

const g = gWithContext<Context>()

export const lists = {
  Person: list<TypeInfo['lists']['Person']>({
    access: allowAll,
    ui: { listView: { initialColumns: ['name', 'badge'] } },
    fields: {
      name: text({ validation: { isRequired: true } }),
      badge: virtual({
        field: g.field({
          type: g.String,
          resolve: item => item.name.toUpperCase(),
        }),
      }),
    },
  }),
}
