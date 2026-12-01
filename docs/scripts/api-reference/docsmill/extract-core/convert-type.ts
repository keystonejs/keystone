import { ts } from './ts.ts'
import { ExtractionHost, getTypeChecker } from './index.ts'
import { assert } from 'emery/assertions'
import { SerializedType } from '../types.ts'
import { convertTypeNode } from './convert-node.ts'

export function convertType<Docs>(type: ts.Type, host: ExtractionHost<Docs>): SerializedType<Docs> {
  const compilerNode = getTypeChecker(host).typeToTypeNode(
    type,
    undefined,
    ts.NodeBuilderFlags.NoTruncation
  )
  assert(compilerNode !== undefined)
  return convertTypeNode(compilerNode, host)
}
