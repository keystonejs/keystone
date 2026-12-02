import { expect, test } from 'vitest'
import supertest from 'supertest'
import { EventEmitter, once } from 'node:events'
import { request } from 'node:http'
import { text } from 'node:stream/consumers'
import { setTimeout } from 'node:timers/promises'
import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { file, image } from '@keystone-6/fields-media-multipart'
// @ts-expect-error graphql-upload does not provide TypeScript declarations
import graphqlUploadExpress from 'graphql-upload/graphqlUploadExpress.mjs'
import { setupTestRunner } from './test-runner.ts'
import { inMemoryStorageStrategy, jpegWithMetadata, readTestFile } from './fields/storage-utils.ts'

const { storage, files } = inMemoryStorageStrategy()
const images = inMemoryStorageStrategy()
const imageStorageEvents = new EventEmitter()
const maxFileSize = 128 * 1024
const graphqlPath = '/api/test-graphql'
const runner = setupTestRunner({
  serve: true,
  config: {
    graphql: { path: graphqlPath },
    server: {
      extendExpressApp(app) {
        app.use(graphqlPath, graphqlUploadExpress({ maxFileSize }))
        app.post('/api/form', (req, res) => {
          req.on('end', () => res.sendStatus(204))
          req.resume()
        })
      },
    },
    lists: {
      Asset: list({
        access: allowAll,
        fields: {
          file: file({ storage }),
          image: image({
            storage: {
              ...images.storage,
              put(key, stream, meta, context) {
                imageStorageEvents.emit('put')
                return images.storage.put(key, stream, meta, context)
              },
            },
          }),
          imageWithLargerMetadata: image({
            storage: images.storage,
            maxImageMetadataBytes: maxFileSize,
          }),
        },
      }),
    },
  },
})

test(
  'explicit middleware supports multipart uploads and enforces file size limits',
  runner(async ({ express }) => {
    const upload = (contents: Buffer) =>
      supertest(express)
        .post(graphqlPath)
        .set('Apollo-Require-Preflight', 'true')
        .field(
          'operations',
          JSON.stringify({
            query: `mutation ($file: Upload!) {
              createAsset(data: { file: { upload: $file } }) {
                file { filename filesize }
              }
            }`,
            variables: { file: null },
          })
        )
        .field('map', JSON.stringify({ '0': ['variables.file'] }))
        .attach('0', contents, 'example.txt')

    const contents = Buffer.from('hello')
    const success = await upload(contents)
    expect(success.status).toBe(200)
    expect(success.body.errors).toBeUndefined()
    const value = success.body.data.createAsset.file
    expect(value.filesize).toBe(contents.length)
    expect(files.get(value.filename)).toEqual(contents)

    const oversized = await upload(Buffer.alloc(maxFileSize + 1))
    expect(oversized.body.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          message: expect.stringContaining(
            `File truncated as it exceeds the ${maxFileSize} byte size limit.`
          ),
        }),
      ])
    )
    expect(files.size).toBe(1)
  })
)

test(
  'multipart middleware leaves other Express routes alone',
  runner(async ({ express }) => {
    await supertest(express).post('/api/form').field('name', 'Example').expect(204)
  })
)

test(
  'chunked multipart JPEG uploads respect the image metadata limit',
  runner(async ({ express }) => {
    const server = express.listen(0, '127.0.0.1')
    try {
      await once(server, 'listening')
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('Expected a TCP listener')
      const { port } = address

      async function upload(
        field: 'image' | 'imageWithLargerMetadata',
        jpeg: Buffer,
        pauseAt?: number
      ) {
        const operations = JSON.stringify({
          query: `mutation ($file: Upload!) {
            createAsset(data: { ${field}: { upload: $file } }) {
              image: ${field} { id width height filesize }
            }
          }`,
          variables: { file: null },
        })
        const boundary = 'keystone-jpeg-test'
        const preamble = [
          `--${boundary}`,
          'Content-Disposition: form-data; name="operations"',
          '',
          operations,
          `--${boundary}`,
          'Content-Disposition: form-data; name="map"',
          '',
          JSON.stringify({ '0': ['variables.file'] }),
          `--${boundary}`,
          'Content-Disposition: form-data; name="0"; filename="keystone.jpeg"',
          'Content-Type: image/jpeg',
          '',
          '',
        ].join('\r\n')

        const signal = AbortSignal.timeout(5000)
        const client = request({
          hostname: '127.0.0.1',
          port,
          method: 'POST',
          path: graphqlPath,
          headers: {
            'Apollo-Require-Preflight': 'true',
            'Content-Type': `multipart/form-data; boundary=${boundary}`,
            'Transfer-Encoding': 'chunked',
          },
          signal,
        })
        const prefix = jpeg.subarray(0, pauseAt)
        async function sendPrefix() {
          client.write(preamble)
          for (let start = 0; start < prefix.length; start += 1460) {
            client.write(prefix.subarray(start, start + 1460))
            await setTimeout(5)
          }
        }

        const [[response]] = await Promise.all([
          once(client, 'response'),
          Promise.all([
            pauseAt === undefined ? undefined : once(imageStorageEvents, 'put', { signal }),
            sendPrefix(),
          ]).then(() => {
            if (pauseAt !== undefined) client.write(jpeg.subarray(pauseAt))
            client.end(`\r\n--${boundary}--\r\n`)
          }),
        ])
        expect(response.statusCode).toBe(200)
        return JSON.parse(await text(response))
      }

      const original = await readTestFile('keystone.jpeg')
      const jpeg = jpegWithMetadata(original, 63_000)
      // Send enough bytes for the 64 KiB metadata read while keeping the request open.
      const pauseAt = 64 * 1024 + 128
      expect(jpeg.length).toBeGreaterThan(pauseAt)
      const result = await upload('image', jpeg, pauseAt)
      expect(result.errors).toBeUndefined()
      expect(result.data.createAsset.image).toMatchObject({
        width: 150,
        height: 152,
        filesize: jpeg.length,
      })
      expect(images.files.get(`${result.data.createAsset.image.id}.jpg`)).toEqual(jpeg)

      const largerJpeg = jpegWithMetadata(original, 70_000)
      const rejected = await upload('image', largerJpeg)
      expect(rejected.errors).toEqual([
        expect.objectContaining({ message: expect.stringContaining('exceeded buffer limits') }),
      ])
      expect(images.files.size).toBe(1)

      const allowed = await upload('imageWithLargerMetadata', largerJpeg)
      expect(allowed.errors).toBeUndefined()
      expect(allowed.data.createAsset.image).toMatchObject({
        width: 150,
        height: 152,
        filesize: largerJpeg.length,
      })
      expect(images.files.get(`${allowed.data.createAsset.image.id}.jpg`)).toEqual(largerJpeg)
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()))
    }
  })
)
