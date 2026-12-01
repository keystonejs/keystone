import { cloudinaryImage } from '@keystone-6/cloudinary'
import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'

export const browser = false

export const lists = {
  Photo: list({
    access: allowAll,
    fields: {
      avatar: cloudinaryImage({
        cloudinary: {
          cloudName: process.env.CLOUDINARY_CLOUD_NAME ?? '',
          apiKey: process.env.CLOUDINARY_API_KEY ?? '',
          apiSecret: process.env.CLOUDINARY_API_SECRET ?? '',
          folder: process.env.CLOUDINARY_API_FOLDER,
        },
      }),
    },
  }),
}
