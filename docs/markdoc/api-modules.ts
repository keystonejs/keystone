import Markdoc, { type RenderableTreeNode, type Tag } from '@markdoc/markdoc'
import type { ApiDefinition } from '../lib/api-reference/types.ts'
import { isTag } from './isTag.ts'

export function groupApiModules(children: RenderableTreeNode[]): RenderableTreeNode[] {
  const result: RenderableTreeNode[] = []
  let module: Tag | undefined

  for (const child of children) {
    if (isTag(child)) {
      const definition =
        child.name === 'ApiDefinition'
          ? (child.attributes.definition as ApiDefinition | undefined)
          : undefined
      const specifier = definition?.exports[0]?.split('#')[0]
      if (specifier) {
        if (module?.attributes.specifier !== specifier) {
          module = new Markdoc.Tag('ApiModule', { specifier })
          result.push(module)
        }
        module.children.push(child)
        continue
      }
      if (child.children.length) child.children = groupApiModules(child.children)
    }
    module = undefined
    result.push(child)
  }

  return result
}
