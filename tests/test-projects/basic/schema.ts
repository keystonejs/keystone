import { action, list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { checkbox, relationship, text, timestamp } from '@keystone-6/core/fields'
import { select } from '@keystone-6/core/fields'

export const lists = {
  Task: list({
    access: allowAll,
    ui: { listView: { initialColumns: ['label', 'priority'] } },
    fields: {
      label: text({ validation: { isRequired: true } }),
      priority: select({
        type: 'enum',
        ui: { views: './custom-cell' },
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
        ui: {
          label: 'Complete',
          itemView: { hidePrompt: true },
          listView: { actionMode: 'hidden' },
        },
        resolve({ where }, context) {
          return context.db.Task.updateOne({
            where,
            data: { isComplete: true, assignedTo: { disconnect: true } },
          })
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
  SecretPlan: list({
    access: allowAll,
    fields: {
      label: text(),
      description: text(),
    },
    ui: {
      hideNavigation: true,
    },
  }),
}
