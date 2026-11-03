import { expect, it } from 'vitest'
import type { ListMeta } from '../../../../types/index.ts'
import { getExpressionFields } from './fields.ts'

// Just what getExpressionFields reads: relationships and ids.
function list(key: string, relationships: Record<string, string>) {
  const fields: Record<string, unknown> = {
    id: { key: 'id', isFilterable: false, fieldMeta: null },
  }
  for (const [field, ref] of Object.entries(relationships))
    fields[field] = {
      key: field,
      label: field,
      isFilterable: true,
      fieldMeta: { refListKey: ref, many: field.endsWith('s') },
      controller: {},
    }
  return {
    key,
    singular: key,
    path: key.toLowerCase(),
    initialSearchFields: [],
    fields,
  } as unknown as ListMeta
}

it('nests relationships to any depth, through cycles, building each list once', () => {
  const lists = {
    Task: list('Task', { assignedTo: 'Person' }),
    Person: list('Person', { tasks: 'Task' }),
  }
  const task = getExpressionFields(lists.Task, lists)
  const field = (fields: typeof task, path: string) => fields.find(field => field.path === path)!
  const person = field(task, 'assignedTo').fields!
  // Task → Person → Task is the same Task fields again, not a copy.
  expect(field(person, 'tasks').fields).toBe(task)
  expect(field(field(field(person, 'tasks').fields!, 'assignedTo').fields!, 'tasks').kind).toBe(
    'many'
  )
  expect(getExpressionFields(lists.Task, lists)).toBe(task)
})
