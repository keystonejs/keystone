import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { text } from '@keystone-6/core/fields'
import { document } from '@keystone-6/fields-document'

export const lists = {
  Page: list({
    access: allowAll,
    ui: { listView: { initialColumns: ['name', 'content'] } },
    fields: {
      name: text({ validation: { isRequired: true } }),
      summary: document({ formatting: { inlineMarks: { bold: true, italic: true } } }),
      content: document({ formatting: true, links: true, dividers: true }),
    },
  }),
}
