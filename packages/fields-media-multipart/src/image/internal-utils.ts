import { JPG } from 'image-size/types/jpg'
import { PNG } from 'image-size/types/png'
import { WEBP } from 'image-size/types/webp'
import { GIF } from 'image-size/types/gif'
import { View } from 'image-size/types/view'
import type { Readable } from 'node:stream'

export function getImageMetadata(bytes: Uint8Array) {
  const view = View.from(bytes)
  try {
    // Call only the supported format handlers so other parsers never inspect uploads.
    for (const [type, checker] of types) {
      if (checker.validate(view)) {
        const result = checker.calculate(view)
        if (result.width === undefined || result.height === undefined) {
          return
        }
        return {
          width: result.width,
          height: result.height,
          extension: type,
        }
      }
    }
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
  }
}

const types = [
  ['jpg', JPG],
  ['png', PNG],
  ['webp', WEBP],
  ['gif', GIF],
] as const

export type ImageExtension = (typeof types)[number][0]

export async function getBytesFromStream(stream: Readable, maxBytes: number): Promise<Buffer> {
  const chunks: Buffer[] = []
  try {
    for await (const chunk of stream) {
      const bytes = chunk.subarray(0, maxBytes)
      chunks.push(bytes)
      maxBytes -= bytes.length
      if (maxBytes === 0) break
    }
    return Buffer.concat(chunks)
  } finally {
    stream.destroy()
  }
}
