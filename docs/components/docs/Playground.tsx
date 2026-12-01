/** @jsxImportSource @emotion/react */
'use client'

import { type ReactNode, useId, useState } from 'react'
import {
  playgroundViews,
  type PlaygroundCode,
  type PlaygroundSnippet,
  type PlaygroundView,
} from '../../lib/playground.ts'
import { Code } from '../primitives/Code.tsx'

const views = ['schema', 'admin', 'graphiql', 'graphql', 'prisma'] as const
const languages = { schema: 'typescript', prisma: 'prisma', graphql: 'graphql' }

type Tab = { id: string; label: string; isCode: boolean; render: () => ReactNode }

function PlaygroundTabs({ tabs, defaultTab }: { tabs: Tab[]; defaultTab?: string }) {
  const id = useId()
  const initialTab = tabs.find(tab => tab.id === defaultTab || tab.label === defaultTab) ?? tabs[0]
  const [selected, select] = useState(initialTab.id)
  const [visited, visit] = useState([initialTab.id])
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
          Example views
        </legend>
        {tabs.map(({ id: key, label, isCode }) => (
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
                fontFamily: isCode ? 'monospace' : undefined,
                'input:checked + &': { background: 'var(--info-bg)', fontWeight: 600 },
                'input:focus-visible + &': { outline: '2px solid currentColor', outlineOffset: -2 },
              }}
            >
              {label}
            </span>
          </label>
        ))}
      </fieldset>
      {tabs
        .filter(tab => visited.includes(tab.id))
        .map(({ id: key, render }) => (
          <div key={key} hidden={key !== selected}>
            {render()}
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
  adminBelow,
  defaultTab,
  liveCollapsed,
}: {
  example: string
  code?: PlaygroundCode
  view?: PlaygroundView
  adminPath?: string
  adminBelow?: boolean
  defaultTab?: string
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
    return codePanel(label, code[key], languages[key])
  }

  function codePanel(label: string, snippet: PlaygroundSnippet | undefined, language: string) {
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
          ...(!view && {
            '.prose &': {
              marginBlock: 0,
              borderInlineWidth: 0,
              borderBottomWidth: 0,
              borderRadius: 0,
            },
          }),
        }}
      >
        <Code
          className={`language-${language}{${snippet?.highlights?.join(',') ?? ''}}[${snippet?.collapses?.join(',') ?? ''}]`}
        >
          {snippet?.source ?? ''}
        </Code>
      </pre>
    )
  }

  function livePanel(key: 'admin' | 'graphiql') {
    if (!liveCollapsed) return panel(key)
    return (
      <details
        onToggle={event => {
          if (event.currentTarget.open) open(true)
        }}
      >
        <summary css={{ cursor: 'pointer', padding: '0.625rem', fontSize: '0.875rem' }}>
          Open {playgroundViews[key]}
        </summary>
        {opened && panel(key)}
      </details>
    )
  }

  if (view && view !== 'admin' && view !== 'graphiql') return panel(view)
  const tabs: Tab[] = (code.schema?.adminSources ?? []).map(source => {
    const label = source.file
    return { id: source.file, label, isCode: true, render: () => codePanel(label, source, 'tsx') }
  })
  tabs.push(
    ...views
      .filter(id => !(adminBelow && id === 'admin'))
      .map(id => ({
        id,
        label: playgroundViews[id],
        isCode: id in languages,
        render: () => panel(id),
      }))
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
      {view ? (
        livePanel(view)
      ) : (
        <>
          <PlaygroundTabs tabs={tabs} defaultTab={defaultTab} />
          {adminBelow && livePanel('admin')}
        </>
      )}
    </div>
  )
}
