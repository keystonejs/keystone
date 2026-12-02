import type { BaseKeystoneTypeInfo, StorageStrategy } from '@keystone-6/core/types'
import type { Readable } from 'node:stream'
import path from 'node:path'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
// @ts-expect-error
import Upload from 'graphql-upload/Upload.mjs'
import mime from 'mime'

export async function collectStream(stream: Readable) {
  let chunks = []
  for await (const chunk of stream) {
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

export function inMemoryStorageStrategy(): {
  storage: StorageStrategy<BaseKeystoneTypeInfo>
  files: Map<string, Uint8Array>
} {
  const files = new Map<string, Uint8Array>()
  return {
    files,
    storage: {
      async put(key, stream, meta) {
        if (files.has(key)) throw new Error(`${key} already exists`)
        files.set(key, await collectStream(stream))
      },
      async delete(key) {
        if (!files.has(key)) throw new Error(`${key} does not exist`)
        files.delete(key)
      },
      url(key) {
        return 'http://localhost:3000/files/' + key
      },
    },
  }
}

type NoopStorageState = { state: 'uploading' | 'done'; bytesSeen: number }

export function noopStorageStrategy(): {
  storage: StorageStrategy<BaseKeystoneTypeInfo>
  files: Map<string, NoopStorageState>
} {
  const files = new Map<string, NoopStorageState>()
  return {
    files,
    storage: {
      async put(key, stream, meta) {
        if (files.has(key)) throw new Error(`${key} already exists`)
        let state: NoopStorageState = { state: 'uploading', bytesSeen: 0 }
        files.set(key, state)
        for await (const chunk of stream) {
          state.bytesSeen += chunk.length
        }
        state.state = 'done'
      },
      async delete(key) {
        if (!files.has(key)) throw new Error(`${key} does not exist`)
        files.delete(key)
      },
      url(key) {
        return 'http://localhost:3000/files/' + key
      },
    },
  }
}

const testFiles = path.resolve(__dirname, 'test-files')

export function prepareTestFile(_filePath: string) {
  const filePath = path.resolve(testFiles, _filePath)
  const upload = new Upload()
  upload.resolve({
    createReadStream: () => fs.createReadStream(filePath),
    filename: path.basename(filePath),
    mimetype: mime.getType(filePath),
    encoding: 'utf-8',
  })
  return { upload }
}

export async function readTestFile(_filePath: string) {
  return await fsp.readFile(path.resolve(testFiles, _filePath))
}

// a JPEG segment is a 2 byte marker followed by a 2 byte length that includes itself
const maxJpegSegmentSize = 2 + 0xffff

export function jpegWithMetadata(image: Buffer, metadataSize: number) {
  const segments: Buffer[] = []
  for (let remaining = metadataSize; remaining > 0; ) {
    // avoid leaving a remainder too small to hold a segment header
    const size =
      remaining > maxJpegSegmentSize && remaining - maxJpegSegmentSize < 4
        ? remaining - 4
        : Math.min(remaining, maxJpegSegmentSize)
    const segment = Buffer.alloc(size)
    segment.writeUInt16BE(0xffef, 0) // APP15
    segment.writeUInt16BE(size - 2, 2)
    segments.push(segment)
    remaining -= size
  }
  return Buffer.concat([image.subarray(0, 2), ...segments, image.subarray(2)])
}
