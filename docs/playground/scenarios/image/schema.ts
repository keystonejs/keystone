import { mkdir, unlink, writeFile } from 'node:fs/promises'
import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { image } from '@keystone-6/fields-media-multipart'

export const browser = false

export const lists = {
  Photo: list({
    access: allowAll,
    fields: {
      avatar: image({
        storage: {
          async put(key, stream) {
            await mkdir('public/files', { recursive: true })
            await writeFile(`public/files/${key}`, stream)
          },
          async delete(key) {
            await unlink(`public/files/${key}`)
          },
          url: key => `/files/${key}`,
        },
      }),
    },
  }),
}
