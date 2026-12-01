import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { json, text } from '@keystone-6/core/fields'

export const lists = {
  Setting: list({
    access: allowAll,
    ui: { listView: { initialColumns: ['name', 'preferences'] } },
    fields: {
      name: text({ validation: { isRequired: true } }),
      preferences: json({ defaultValue: { theme: 'light', notifications: true } }),
    },
  }),
}
