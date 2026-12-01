import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { text } from '@keystone-6/core/fields'

// docs:start
export const lists = {
  Note: list({
    access: allowAll,
    fields: {
      title: text({ validation: { isRequired: true } }),
      // docs:highlight
      body: text({ ui: { displayMode: 'textarea' } }),
    },
  }),
}
// docs:end
