export const apiReferenceSlug = 'reference/api'
export const apiReferencePath = `/docs/${apiReferenceSlug}`

export type ApiCategory = 'keystone' | 'dependencies'

export type ApiDefinition = {
  id: string
  name: string
  exports: string[]
  declarations: { html: string; docs: string }[]
  related?: ApiDefinition[]
}

export type ApiEntry = Pick<ApiDefinition, 'name'> & {
  href: string
  definition?: ApiDefinition
  related?: ApiDefinition[]
}

export type ApiPackage = {
  name: string
  category: ApiCategory
  count: number
  slug: string
}

export type ApiIndex = {
  scope: ApiCategory
  packages: ApiPackage[]
}

export type ApiPackagePage = {
  groups: { name: string; entries: ApiEntry[] }[]
}
