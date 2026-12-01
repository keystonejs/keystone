import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { text, timestamp } from '@keystone-6/core/fields'

export const lists = {
  Meeting: list({
    access: allowAll,
    ui: { listView: { initialColumns: ['name', 'startsAt'] } },
    fields: {
      name: text({ validation: { isRequired: true } }),
      startsAt: timestamp({ validation: { isRequired: true } }),
    },
  }),
}
