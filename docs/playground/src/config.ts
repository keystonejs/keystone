import { config } from '@keystone-6/core'
import type { KeystoneConfig, KeystoneConfigPre } from '@keystone-6/core/types'

export type ScenarioLists = KeystoneConfigPre['lists']

export type ConfigureScenario = (base: KeystoneConfig) => KeystoneConfig

export function createPlaygroundConfig(
  lists: ScenarioLists,
  provider: 'sqlite' | 'postgresql' = 'sqlite',
  configure?: ConfigureScenario
) {
  const base = config({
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
  return configure?.(base) ?? base
}
