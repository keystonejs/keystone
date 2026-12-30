import type {
  BaseKeystoneTypeInfo,
  BaseListTypeInfo,
  CommonFieldConfig,
  FieldHooks,
  FieldTypeFunc,
  KeystoneContext,
  MaybePromise,
  StorageStrategy,
} from '@keystone-6/core/types'
import { fieldType } from '@keystone-6/core/types'
import { g, selectItem } from '@keystone-6/core'
import { merge } from '../resolve-hooks.ts'
import type { InferValueFromArg, InferValueFromInputType } from '@keystone-6/core/graphql-ts'
import { randomBytes } from 'node:crypto'
import { Transform } from 'node:stream'
import { Upload } from '../upload.ts'

export type FieldTypeInfo = {
  item: undefined
  inputs: {
    create: InferValueFromInputType<typeof FileFieldInput> | null | undefined
    update: InferValueFromInputType<typeof FileFieldInput> | null | undefined
    where: undefined
    uniqueWhere: undefined
    orderBy: undefined
  }
  prisma: {
    create: undefined
    update: undefined
  }
}

export type FileFieldConfig<ListTypeInfo extends BaseListTypeInfo> = CommonFieldConfig<
  ListTypeInfo,
  FieldTypeInfo
> & {
  storage: StorageStrategy<ListTypeInfo['all']>
  transformName?: (originalFilename: string) => MaybePromise<string>
  db?: {
    extendPrismaSchema?: (field: string) => string
  }
}

const FileFieldInput = g.inputObject({
  name: 'FileFieldInput',
  fields: {
    upload: g.arg({ type: g.nonNull(Upload) }),
  },
})

const inputArg = g.arg({ type: FileFieldInput })

const FileFieldOutput = g.object<{
  filename: string
  filesize: number
  url: (_args: {}, context: KeystoneContext) => Promise<string>
}>()({
  name: 'FileFieldOutput',
  fields: {
    filename: g.field({ type: g.nonNull(g.String) }),
    filesize: g.field({ type: g.nonNull(g.Int) }),
    url: g.field({ type: g.nonNull(g.String) }),
  },
})

async function inputResolver(
  storage: StorageStrategy<BaseKeystoneTypeInfo>,
  transformName: (originalFilename: string) => Promise<string> | string,
  context: KeystoneContext,
  data: InferValueFromArg<typeof inputArg>
) {
  if (data === null || data === undefined) return { filename: data, filesize: data }
  const upload = await data.upload
  const stream = upload.createReadStream()
  let filesize = 0
  // Count bytes through a Transform instead of a 'data' listener on the upload
  // stream itself: a 'data' listener puts the stream into flowing mode, so any
  // bytes emitted while transformName or storage.put is still waiting (both
  // may be async) would be counted but never reach storage. Piping into a
  // Transform buffers with backpressure until storage starts reading.
  const countingStream = new Transform({
    transform(chunk, _encoding, callback) {
      filesize += chunk.length
      callback(null, chunk)
    },
  })
  stream.on('error', error => countingStream.destroy(error))
  stream.pipe(countingStream)

  const filename = await transformName(upload.filename)
  await storage.put(
    filename,
    countingStream,
    { contentType: 'application/octet-stream' },
    context
  )
  return { filename, filesize }
}

export function file<ListTypeInfo extends BaseListTypeInfo>(
  config: FileFieldConfig<ListTypeInfo>
): FieldTypeFunc<ListTypeInfo> {
  const { transformName = defaultTransformName } = config
  return meta => {
    const { fieldKey } = meta

    if ('isIndexed' in config) {
      throw Error("isIndexed: 'unique' is not a supported option for field type file")
    }

    const afterOperationResolver: Extract<
      FieldHooks<BaseListTypeInfo, FieldTypeInfo>['afterOperation'],
      (args: any) => any
    > = selectItem(
      async function afterOperationResolver(args) {
        if (args.operation === 'update' || args.operation === 'delete') {
          const filenameKey = `${fieldKey}_filename`
          const oldFilename = args.originalItem[filenameKey] as string | null | undefined
          const newFilename = args.item?.[filenameKey] as string | null | undefined

          // this will occur on an update where a file already existed but has been
          // changed, or on a delete, where there is no longer an item
          // but not when the old and new filenames are the same (in that case, presumably the file has been overwritten)
          if (typeof oldFilename === 'string' && oldFilename !== newFilename) {
            await config.storage.delete(oldFilename, args.context)
          }
        }
      },
      {
        [`${fieldKey}_filename`]: true,
      }
    )

    return fieldType({
      kind: 'multi',
      extendPrismaSchema: config.db?.extendPrismaSchema,
      fields: {
        filesize: { kind: 'scalar', scalar: 'Int', mode: 'optional' },
        filename: { kind: 'scalar', scalar: 'String', mode: 'optional' },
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
          resolve: (data, context) => inputResolver(config.storage, transformName, context, data),
        },
        update: {
          arg: inputArg,
          resolve: (data, context) => inputResolver(config.storage, transformName, context, data),
        },
      },
      output: g.fieldTypeOutput({
        type: FileFieldOutput,
        select: {},
        resolve({ value: { filesize, filename } }) {
          if (filename === null) return null
          if (filesize === null) return null
          return {
            filename,
            filesize,
            url: async (_, context) => config.storage.url(filename, context),
          }
        },
      }),
      __ksTelemetryFieldTypeName: '@keystone-6/file',
      views: '@keystone-6/fields-media-multipart/file/views',
    })
  }
}

// appends a 128-bit random identifier to the filename to prevent guessing
function defaultTransformName(path: string) {
  // this regex lazily matches for any characters that aren't a new line
  // it then optionally matches the last instance of a "." symbol
  // followed by any alphanumerical character before the end of the string
  const [, name, ext] = path.match(/^([^:\n].*?)(\.[A-Za-z0-9]{0,10})?$/) as RegExpMatchArray

  const id = randomBytes(16).toString('base64url')
  const urlSafeName = name.replace(/[^A-Za-z0-9]/g, '-')
  if (ext) return `${urlSafeName}-${id}${ext}`
  return `${urlSafeName}-${id}`
}
