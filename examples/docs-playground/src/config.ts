import { config } from '@keystone-6/core'
import type { KeystoneConfigPre } from '@keystone-6/core/types'

export type ScenarioLists = KeystoneConfigPre['lists']

export function createPlaygroundConfig(
  lists: ScenarioLists,
  provider: 'sqlite' | 'postgresql' = 'sqlite'
) {
  return config({
    db: {
      provider,
      idField: { kind: 'autoincrement' },
      prismaSchemaPath: 'generated/schema.prisma',
      prismaClientOptions: () => ({}),
      extendPrismaSchema: schema =>
        schema.replace(
          'generator client {',
          `generator client {
  runtime             = "workerd"
  compilerBuild       = "small"
  moduleFormat        = "esm"
  importFileExtension = "js"`
        ),
    },
    graphql: { schemaPath: 'generated/schema.graphql' },
    lists,
  })
}
