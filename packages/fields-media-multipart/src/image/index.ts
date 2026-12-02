import type {
  BaseListTypeInfo,
  FieldTypeFunc,
  CommonFieldConfig,
  KeystoneContext,
  BaseKeystoneTypeInfo,
  MaybePromise,
  FieldHooks,
  StorageStrategy,
} from '@keystone-6/core/types'
import { fieldType } from '@keystone-6/core/types'
import { g, selectItem } from '@keystone-6/core'
import { SUPPORTED_IMAGE_EXTENSIONS } from './utils.ts'
import { merge } from '../resolve-hooks.ts'
import type { InferValueFromArg, InferValueFromInputType } from '@keystone-6/core/graphql-ts'
import { randomBytes } from 'node:crypto'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { Upload } from '../upload.ts'
import type { ImageExtension } from './internal-utils.ts'
import { getBytesFromStream, getImageMetadata } from './internal-utils.ts'

export type FieldTypeInfo = {
  item: undefined
  inputs: {
    create: InferValueFromInputType<typeof ImageFieldInput> | null | undefined
    update: InferValueFromInputType<typeof ImageFieldInput> | null | undefined
    where: undefined
    uniqueWhere: undefined
    orderBy: undefined
  }
  prisma: {
    create: undefined
    update: undefined
  }
}

export type ImageFieldConfig<ListTypeInfo extends BaseListTypeInfo> = CommonFieldConfig<
  ListTypeInfo,
  FieldTypeInfo
> & {
  storage: StorageStrategy<ListTypeInfo['all']>
  /** Maximum number of bytes inspected for image dimensions. Defaults to 64 KiB. */
  maxImageMetadataBytes?: number
  transformName?: (originalFilename: string, extension: string) => MaybePromise<string>
  db?: {
    extendPrismaSchema?: (field: string) => string
  }
}

// TODO: dynamic
const ImageExtensionEnum = g.enum({
  name: 'ImageExtension',
  values: g.enumValues(SUPPORTED_IMAGE_EXTENSIONS),
})

const ImageFieldInput = g.inputObject({
  name: 'ImageFieldInput',
  fields: {
    upload: g.arg({ type: g.nonNull(Upload) }),
  },
})

const inputArg = g.arg({ type: ImageFieldInput })

type ImageData = {
  id: string
  extension: ImageExtension
  filesize: number
  width: number
  height: number
  url: (_args: {}, context: KeystoneContext) => Promise<string>
}

const ImageFieldOutput = g.object<ImageData>()({
  name: 'ImageFieldOutput',
  fields: {
    id: g.field({ type: g.nonNull(g.ID) }),
    url: g.field({ type: g.nonNull(g.String) }),
    extension: g.field({ type: g.nonNull(ImageExtensionEnum) }),
    filesize: g.field({ type: g.nonNull(g.Int) }),
    width: g.field({ type: g.nonNull(g.Int) }),
    height: g.field({ type: g.nonNull(g.Int) }),
  },
})

async function inputResolver(
  storage: StorageStrategy<BaseKeystoneTypeInfo>,
  transformName: (originalFilename: string, extension: string) => MaybePromise<string>,
  maxImageMetadataBytes: number,
  context: KeystoneContext,
  data: InferValueFromArg<typeof inputArg>
): Promise<{
  id: string | null | undefined
  extension: ImageExtension | null | undefined
  filesize: number | null | undefined
  width: number | null | undefined
  height: number | null | undefined
}> {
  if (data === null || data === undefined) {
    return {
      id: data,
      extension: data,
      filesize: data,
      width: data,
      height: data,
    }
  }

  const upload = await data.upload
  const buffer = await getBytesFromStream(upload.createReadStream(), maxImageMetadataBytes)
  const metadata = getImageMetadata(buffer)
  if (!metadata) {
    throw new Error('File type not found')
  }

  const { extension, height, width } = metadata
  const id = await transformName(upload.filename, extension)
  const uploadStream = upload.createReadStream()
  let filesize = 0
  const storageStream = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      filesize += chunk.length
      callback(null, chunk)
    },
  })

  async function putImage() {
    await storage.put(
      `${id}.${extension}`,
      storageStream,
      {
        contentType: {
          png: 'image/png',
          webp: 'image/webp',
          gif: 'image/gif',
          jpg: 'image/jpeg',
        }[extension],
      },
      context
    )
    if (!storageStream.readableEnded) {
      throw new Error('Image storage finished before reading the entire upload')
    }
  }

  try {
    await Promise.all([pipeline(uploadStream, storageStream), putImage()])
  } finally {
    uploadStream.destroy()
    storageStream.destroy()
  }

  return {
    filesize,
    id,
    extension,
    height,
    width,
  }
}

const extensionsSet = new Set<string>(SUPPORTED_IMAGE_EXTENSIONS)

function isValidImageExtension(extension: string): extension is ImageExtension {
  return extensionsSet.has(extension)
}

export function image<ListTypeInfo extends BaseListTypeInfo>(
  config: ImageFieldConfig<ListTypeInfo>
): FieldTypeFunc<ListTypeInfo> {
  const { transformName = defaultTransformName, maxImageMetadataBytes = 64 * 1024 } = config
  if (!Number.isSafeInteger(maxImageMetadataBytes) || maxImageMetadataBytes <= 0) {
    throw new Error('maxImageMetadataBytes must be a positive safe integer')
  }
  const resolveInput = (data: InferValueFromArg<typeof inputArg>, context: KeystoneContext) =>
    inputResolver(config.storage, transformName, maxImageMetadataBytes, context, data)
  return meta => {
    const { fieldKey } = meta

    if ('isIndexed' in config) {
      throw Error("isIndexed: 'unique' is not a supported option for field type image")
    }

    const afterOperationResolver: Extract<
      FieldHooks<BaseListTypeInfo, FieldTypeInfo>['afterOperation'],
      (args: any) => any
    > = selectItem(
      async function afterOperationResolver(args) {
        if (args.operation === 'update' || args.operation === 'delete') {
          const idKey = `${fieldKey}_id`
          const oldId = args.originalItem?.[idKey] as string | null | undefined
          const newId = args.item?.[idKey] as string | null | undefined
          const extensionKey = `${fieldKey}_extension`
          const oldExtension = args.originalItem?.[extensionKey] as string | null | undefined
          const newExtension = args.item?.[extensionKey] as string | null | undefined
          // this will occur on an update where an image already existed but has been
          // changed, or on a delete, where there is no longer an item
          if (
            typeof oldId === 'string' &&
            typeof oldExtension === 'string' &&
            isValidImageExtension(oldExtension) &&
            (oldId !== newId || oldExtension !== newExtension)
          ) {
            await config.storage.delete(`${oldId}.${oldExtension}`, args.context)
          }
        }
      },
      {
        [`${fieldKey}_id`]: true,
        [`${fieldKey}_extension`]: true,
      }
    )

    return fieldType({
      kind: 'multi',
      extendPrismaSchema: config.db?.extendPrismaSchema,
      fields: {
        id: { kind: 'scalar', scalar: 'String', mode: 'optional' },
        extension: { kind: 'scalar', scalar: 'String', mode: 'optional' },
        filesize: { kind: 'scalar', scalar: 'Int', mode: 'optional' },
        width: { kind: 'scalar', scalar: 'Int', mode: 'optional' },
        height: { kind: 'scalar', scalar: 'Int', mode: 'optional' },
      },
    })({
      ...config,
      hooks: {
        ...config.hooks,
        afterOperation: merge(config.hooks?.afterOperation, {
          update: afterOperationResolver,
          delete: afterOperationResolver,
        }),
      },
      input: {
        create: {
          arg: inputArg,
          resolve: resolveInput,
        },
        update: {
          arg: inputArg,
          resolve: resolveInput,
        },
      },
      output: g.fieldTypeOutput({
        type: ImageFieldOutput,
        select: {},
        resolve({ value: { id, extension, filesize, width, height } }): ImageData | null {
          if (id === null) return null
          if (extension === null) return null
          if (filesize === null) return null
          if (width === null) return null
          if (height === null) return null
          if (!isValidImageExtension(extension)) return null // TODO: dynamic

          return {
            id,
            filesize,
            width,
            height,
            extension,
            url: async (_, context) => config.storage.url(`${id}.${extension}`, context),
          }
        },
      }),
      __ksTelemetryFieldTypeName: '@keystone-6/image',
      views: '@keystone-6/fields-media-multipart/image/views',
    })
  }
}

function defaultTransformName(_: string) {
  return randomBytes(16).toString('base64url')
}
