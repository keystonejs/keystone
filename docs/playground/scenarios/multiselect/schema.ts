import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { multiselect, text } from '@keystone-6/core/fields'

export const lists = {
  Ticket: list({
    access: allowAll,
    ui: { listView: { initialColumns: ['name', 'labels'] } },
    fields: {
      name: text({ validation: { isRequired: true } }),
      labels: multiselect({
        type: 'enum',
        options: [
          { label: 'Bug', value: 'bug' },
          { label: 'Urgent', value: 'urgent' },
        ],
        defaultValue: [],
      }),
      affectedAreas: multiselect({
        options: ['login', 'billing', 'reporting'],
        ui: { displayMode: 'checkboxes' },
      }),
    },
  }),
}
