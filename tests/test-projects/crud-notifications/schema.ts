import { action, list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { checkbox, relationship, text, timestamp } from '@keystone-6/core/fields'
import { select } from '@keystone-6/core/fields'

export const lists = {
  Task: list({
    access: {
      operation: allowAll,
      item: {
        delete: async ({ item }) => {
          const matchString = (item.label as string).replace(/([\d])+/g, '').trim()
          return !['do not delete', 'do not destroy', 'do not kill'].includes(matchString)
        },
      },
    },
    fields: {
      label: text({ validation: { isRequired: true } }),
      priority: select({
        type: 'enum',
        options: [
          { label: 'Low', value: 'low' },
          { label: 'Medium', value: 'medium' },
          { label: 'High', value: 'high' },
        ],
      }),
      isComplete: checkbox(),
      assignedTo: relationship({ ref: 'Person.tasks', many: false }),
      finishBy: timestamp(),
    },
    actions: {
      complete: action({
        access: allowAll,
        async resolve({ where }, context) {
          return await context.db.Task.updateOne({ where, data: { isComplete: true } })
        },
        ui: {
          label: 'Complete',
          messages: { successMany: 'Completed {countSuccess} {singular|plural}' },
          listView: { actionMode: 'enabled' },
        },
      }),
    },
  }),
  Person: list({
    access: allowAll,
    fields: {
      name: text({ validation: { isRequired: true } }),
      tasks: relationship({ ref: 'Task.assignedTo', many: true }),
    },
  }),
}
