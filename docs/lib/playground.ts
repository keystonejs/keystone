export const playgroundId = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export const playgroundAdminPath = /^\/(?!\/)[^\\?#\s]*$/

export const playgroundViews = {
  schema: 'schema.ts',
  admin: 'Admin UI',
  prisma: 'schema.prisma',
  graphql: 'schema.graphql',
  graphiql: 'GraphiQL',
} as const

export type PlaygroundView = keyof typeof playgroundViews
export type PlaygroundSnippet = {
  source: string
  highlights?: number[]
  hovers?: { line: number; character: number; length: number; text: string }[]
}
export type PlaygroundCode = Partial<Record<'schema' | 'prisma' | 'graphql', PlaygroundSnippet>>

export function playgroundKey(example: string, view?: PlaygroundView) {
  return `${example}:${view ?? ''}`
}
