import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { text } from '@keystone-6/core/fields'
import { password } from '@keystone-6/auth'

export const lists = {
  Account: list({
    access: allowAll,
    ui: { listView: { initialColumns: ['name', 'password'] } },
    fields: {
      name: text({ validation: { isRequired: true } }),
      password: password({ validation: { isRequired: true, length: { min: 10 } } }),
    },
  }),
}
