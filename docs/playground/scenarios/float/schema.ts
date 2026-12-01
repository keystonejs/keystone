import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { float, text } from '@keystone-6/core/fields'

export const lists = {
  Reading: list({
    access: allowAll,
    ui: { listView: { initialColumns: ['name', 'temperature'] } },
    fields: {
      name: text({ validation: { isRequired: true } }),
      temperature: float({ validation: { min: -100, max: 100 } }),
    },
  }),
}
