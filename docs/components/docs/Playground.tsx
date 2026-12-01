/** @jsxImportSource @emotion/react */
'use client'

import { type ReactNode, useId, useState } from 'react'
import { playgroundViews, type PlaygroundCode, type PlaygroundView } from '../../lib/playground.ts'
import { Code } from '../primitives/Code.tsx'

const codeViews = ['schema', 'prisma', 'graphql'] as const
const liveViews = ['admin', 'graphiql'] as const
const languages = { schema: 'typescript', prisma: 'prisma', graphql: 'graphql' }

function ViewGroup({
  label,
  views,
  children,
}: {
  label: string
  views: readonly PlaygroundView[]
  children: (key: PlaygroundView) => ReactNode
}) {
  const id = useId()
  const [selected, select] = useState<PlaygroundView>(views[0])
  const [visited, visit] = useState<PlaygroundView[]>([views[0]])
  return (
    <div>
      <fieldset
        css={{
          border: 0,
          padding: '0.25rem',
          margin: 0,
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.125rem',
        }}
      >
        <legend
          css={{
            position: 'absolute',
            width: 1,
            height: 1,
            overflow: 'hidden',
            clipPath: 'inset(50%)',
          }}
        >
          {label}
        </legend>
        {views.map(key => (
          <label key={key} css={{ position: 'relative', cursor: 'pointer' }}>
            <input
              type="radio"
              name={id}
              checked={selected === key}
              onChange={() => {
                select(key)
                visit(previous => (previous.includes(key) ? previous : [...previous, key]))
              }}
              css={{ position: 'absolute', width: 1, height: 1, opacity: 0 }}
            />
            <span
              css={{
                display: 'block',
                padding: '0.25rem 0.5rem',
                borderRadius: 5,
                fontSize: '0.8125rem',
                fontFamily: key in languages ? 'monospace' : undefined,
                'input:checked + &': { background: 'var(--info-bg)', fontWeight: 600 },
                'input:focus-visible + &': { outline: '2px solid currentColor', outlineOffset: -2 },
              }}
            >
              {playgroundViews[key]}
            </span>
          </label>
        ))}
      </fieldset>
      {visited.map(key => (
        <div key={key} hidden={key !== selected}>
          {children(key)}
        </div>
      ))}
    </div>
  )
}

export function Playground({
  example,
  code = {},
  view,
  adminPath,
  liveCollapsed,
}: {
  example: string
  code?: PlaygroundCode
  view?: PlaygroundView
  adminPath?: string
  liveCollapsed?: boolean
}) {
  const [opened, open] = useState(false)
  function panel(key: PlaygroundView) {
    const label = playgroundViews[key]
    if (key === 'admin' || key === 'graphiql') {
      const route = key === 'admin' && adminPath ? `#${adminPath}` : ''
      return (
        <iframe
          title={`${label} for ${example}`}
          src={`/_playground/${example}/${key}.html${route}`}
          loading="lazy"
          css={{
            display: 'block',
            width: '100%',
            height: 'clamp(24rem, 60vh, 34rem)',
            borderTop: '1px solid var(--border)',
            borderInline: 0,
            borderBottom: 0,
          }}
        />
      )
    }
    const snippet = code[key]
    return (
      <pre
        aria-label={label}
        role="region"
        tabIndex={0}
        css={{
          maxHeight: view ? undefined : '26rem',
          overflowY: 'auto',
          whiteSpace: 'pre-wrap',
          overflowWrap: 'anywhere',
          '--code-block-padding': '1em',
          ...(!view && { margin: 0, borderInline: 0, borderBottom: 0, borderRadius: 0 }),
        }}
      >
        <Code
          className={`language-${languages[key]}{${snippet?.highlights?.join(',') ?? ''}}`}
          hovers={snippet?.hovers}
        >
          {snippet?.source ?? ''}
        </Code>
      </pre>
    )
  }

  if (view && view !== 'admin' && view !== 'graphiql') return panel(view)
  const live = view ? (
    panel(view)
  ) : (
    <ViewGroup label="Live example" views={liveViews}>
      {panel}
    </ViewGroup>
  )
  return (
    <div
      css={{
        marginBlock: '1.5rem',
        minWidth: 0,
        border: '1px solid var(--border)',
        borderRadius: 8,
      }}
    >
      {!view && (
        <ViewGroup label="Code and schemas" views={codeViews}>
          {panel}
        </ViewGroup>
      )}
      <div css={{ borderTop: view ? 0 : '1px solid var(--border)' }}>
        {liveCollapsed ? (
          <details
            onToggle={event => {
              if (event.currentTarget.open) open(true)
            }}
          >
            <summary css={{ cursor: 'pointer', padding: '0.625rem', fontSize: '0.875rem' }}>
              {view ? `Open ${playgroundViews[view]}` : 'Try the example'}
            </summary>
            {opened && live}
          </details>
        ) : (
          live
        )}
      </div>
    </div>
  )
}
