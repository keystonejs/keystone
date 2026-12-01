import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { checkbox, text } from '@keystone-6/core/fields'

export const lists = {
  Task: list({
    access: allowAll,
    ui: { listView: { initialColumns: ['name', 'done'] } },
    fields: {
      name: text({ validation: { isRequired: true } }),
      done: checkbox({ defaultValue: false }),
    },
  }),
}
