import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { select, text } from '@keystone-6/core/fields'

export const lists = {
  Ticket: list({
    access: allowAll,
    ui: { listView: { initialColumns: ['name', 'priority'] } },
    fields: {
      name: text({ validation: { isRequired: true } }),
      priority: select({
        type: 'enum',
        options: [
          { label: 'Normal', value: 'normal' },
          { label: 'Urgent', value: 'urgent' },
        ],
        defaultValue: 'normal',
      }),
    },
  }),
}
