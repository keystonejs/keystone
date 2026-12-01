import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { integer, text } from '@keystone-6/core/fields'

export const lists = {
  Stock: list({
    access: allowAll,
    ui: { listView: { initialColumns: ['name', 'quantity'] } },
    fields: {
      name: text({ validation: { isRequired: true } }),
      quantity: integer({ defaultValue: 0, validation: { min: 0 } }),
    },
  }),
}
