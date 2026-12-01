import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { bytes, text } from '@keystone-6/core/fields'

export const lists = {
  Packet: list({
    access: allowAll,
    ui: { listView: { initialColumns: ['name', 'payload'] } },
    fields: {
      name: text({ validation: { isRequired: true } }),
      payload: bytes({ validation: { length: { max: 1024 } } }),
    },
  }),
}
