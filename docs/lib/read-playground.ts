import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  playgroundId,
  playgroundViews,
  type PlaygroundCode,
  type PlaygroundView,
} from './playground.ts'

const codeFiles = { schema: 'schema.json', prisma: 'schema.prisma', graphql: 'schema.graphql' }

export async function readPlayground(
  example: string,
  view?: PlaygroundView
): Promise<PlaygroundCode> {
  if (typeof example !== 'string' || !playgroundId.test(example))
    throw new Error(`Invalid playground example: ${example}`)
  if (view && !Object.hasOwn(playgroundViews, view))
    throw new Error(`Invalid playground view: ${view}`)
  const dir = join(process.cwd(), 'public/_playground', example)
  try {
    if (view === 'admin' || view === 'graphiql') {
      await readFile(join(dir, `${view}.html`))
      return {}
    }
    return Object.fromEntries(
      await Promise.all(
        Object.entries(codeFiles)
          .filter(([key]) => !view || key === view)
          .map(async ([key, file]) => {
            const text = await readFile(join(dir, file), 'utf8')
            return [key, key === 'schema' ? JSON.parse(text) : { source: text }]
          })
      )
    )
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    throw new Error(`Missing playground example "${example}". Run the docs playground build.`, {
      cause: error,
    })
  }
}
