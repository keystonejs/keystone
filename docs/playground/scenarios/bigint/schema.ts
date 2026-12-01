import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { bigInt, text } from '@keystone-6/core/fields'

export const lists = {
  Counter: list({
    access: allowAll,
    ui: { listView: { initialColumns: ['name', 'total'] } },
    fields: {
      name: text({ validation: { isRequired: true } }),
      total: bigInt({ validation: { isRequired: true } }),
    },
  }),
}
