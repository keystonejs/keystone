import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { calendarDay, text } from '@keystone-6/core/fields'

export const lists = {
  Event: list({
    access: allowAll,
    ui: { listView: { initialColumns: ['name', 'day'] } },
    fields: {
      name: text({ validation: { isRequired: true } }),
      day: calendarDay({ validation: { isRequired: true } }),
    },
  }),
}
