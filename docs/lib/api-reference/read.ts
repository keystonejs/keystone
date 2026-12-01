import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ApiDefinition, ApiIndex, ApiPackagePage } from './types.ts'

async function readSnapshot<T>(path: string): Promise<T | undefined> {
  try {
    return JSON.parse(await readFile(join(process.cwd(), 'generated/api-reference', path), 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
    throw error
  }
}

export function readApiIndex() {
  return readSnapshot<ApiIndex>('index.json')
}

export function readApiPackagePage(path: string) {
  return readSnapshot<ApiPackagePage>(`packages/${path}.json`)
}

export function readInlineApis(slug: string) {
  return readSnapshot<Record<string, ApiDefinition>>(`inline/${slug}.json`)
}
