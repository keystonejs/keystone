import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { checkbox, relationship, select, text, timestamp } from '@keystone-6/core/fields'
import type { TypeInfo } from './generated/keystone/types.ts'

export const lists = {
  Task: list<TypeInfo['lists']['Task']>({
    access: allowAll,
    ui: {
      listView: {
        initialColumns: ['label', 'priority', 'isComplete', 'assignedTo', 'finishBy', 'id'],
        initialFilter: { isComplete: { equals: false } },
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
      assignedTo: relationship({ ref: 'Person.tasks' }),
      finishBy: timestamp(),
    },
  }),
  Person: list<TypeInfo['lists']['Person']>({
    access: allowAll,
    ui: {
      listView: { initialColumns: ['name', 'tasks', 'id'] },
    },
    fields: {
      name: text({ validation: { isRequired: true }, isIndexed: 'unique' }),
      tasks: relationship({
        ref: 'Task.assignedTo',
        many: true,
        ui: { displayMode: 'table', itemView: { fieldMode: 'read' } },
      }),
    },
  }),
}
