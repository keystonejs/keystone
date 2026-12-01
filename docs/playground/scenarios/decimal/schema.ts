import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { decimal, text } from '@keystone-6/core/fields'

export const database = 'postgresql'

export const lists = {
  Invoice: list({
    access: allowAll,
    ui: { listView: { initialColumns: ['name', 'amount'] } },
    fields: {
      name: text({ validation: { isRequired: true } }),
      amount: decimal({
        precision: 12,
        scale: 2,
        validation: { isRequired: true, min: '0' },
      }),
    },
  }),
}
