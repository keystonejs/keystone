import {
  apiReferencePath,
  type ApiDefinition as Definition,
} from '../../lib/api-reference/types.ts'
import type { ReactNode } from 'react'
import { H2 } from './Heading.tsx'
import './api-reference.css'

export function ApiModule({
  specifier,
  id,
  children,
}: {
  specifier: string
  id?: string
  children: ReactNode
}) {
  const declaration = (
    <>
      <span className="api-token-keyword">module</span>{' '}
      <span className="api-token-string">{JSON.stringify(specifier)}</span>
      {' {'}
    </>
  )
  return (
    <section className="api-module">
      {id ? (
        <H2 className="api-module-heading" id={id}>
          {declaration}
        </H2>
      ) : (
        <div className="api-module-heading">{declaration}</div>
      )}
      <div className="api-nested">{children}</div>
      <div className="api-module-close" aria-hidden="true">
        {'}'}
      </div>
    </section>
  )
}

export function ApiReferencedTypes({ types }: { types?: Definition[] }) {
  if (!types?.length) return null
  return (
    <details className="api-related">
      <summary>Referenced types</summary>
      <div className="api-nested">
        {types.map(child => (
          <ApiDefinition key={child.id} definition={child} nested />
        ))}
      </div>
    </details>
  )
}

export function ApiDefinition({
  definition,
  symbol,
  nested = false,
}: {
  definition?: Definition
  symbol?: string
  nested?: boolean
}) {
  if (!definition) {
    return (
      <p>
        Type definition for <code>{symbol}</code> is unavailable. See the{' '}
        <a href={apiReferencePath}>API reference</a>.
      </p>
    )
  }

  const inline = symbol !== undefined
  const Heading = nested ? 'h4' : 'h3'
  return (
    <section className="api-symbol" id={inline ? definition.id : undefined}>
      {!inline && (
        <Heading className="api-symbol-heading" id={definition.id}>
          <a href={`#${definition.id}`}>{definition.name}</a>
        </Heading>
      )}
      {definition.declarations.map(({ html, docs }, i) => (
        <div key={i}>
          {/* Both fragments are generated with React's static renderer from the declarations. */}
          {docs && <div dangerouslySetInnerHTML={{ __html: docs }} />}
          <div
            className="api-signature"
            role="group"
            aria-label={`${definition.name} signature`}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </div>
      ))}
      <ApiReferencedTypes types={definition.related} />
    </section>
  )
}
