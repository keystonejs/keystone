/** @jsxImportSource @emotion/react */

'use client'

import { Highlight, Prism, type LineOutputProps, type TokenOutputProps } from 'prism-react-renderer'
import { type ReactNode, useEffect, useMemo, useState } from 'react'

import theme from '../../lib/prism-theme.ts'
import type { PlaygroundSnippet } from '../../lib/playground.ts'

Prism.languages.prisma = {
  comment: /\/\/[^\n]*/,
  string: { pattern: /"(?:\\.|[^"\\\n])*"/, greedy: true },
  'class-name': { pattern: /(\b(?:model|enum|type|view)\s+)\w+/, lookbehind: true },
  keyword: /\b(?:datasource|generator|model|enum|type|view)\b/,
  builtin: /\b(?:BigInt|Boolean|Bytes|DateTime|Decimal|Float|Int|Json|String|Unsupported)\b/,
  function: /@@?[\w.]+|\b\w+(?=\()/,
  boolean: /\b(?:true|false)\b/,
  number: /\b\d+(?:\.\d+)?\b/,
  punctuation: /[{}[\](),?]/,
}

type Range = { start: number; end: number }
type CollapseRange = Range & { isCollapsed: boolean }

const getRanges = (lines: string): Range[] => {
  const ranges: Range[] = []

  lines.split(',').forEach(lineRange => {
    if (lineRange.length) {
      const [range1, range2] = lineRange.split('-')

      let parsedRange1 = parseInt(range1)
      const parsedRange2 = parseInt(range2)

      if (isNaN(parsedRange1)) {
        throw new Error(`When trying to do highlighting, error in {${lines}}`)
      }

      if (!isNaN(parsedRange2)) {
        ranges.push({ start: parsedRange1 - 1, end: parsedRange2 - 1 })
        while (parsedRange1 <= parsedRange2) {
          parsedRange1++
        }
      } else {
        ranges.push({ start: parsedRange1 - 1, end: parsedRange1 - 1 })
      }
    }
  })

  return ranges
}

const parseClassName = (
  className?: string
): { highlightRanges: Range[]; collapseRanges: CollapseRange[]; language: string } => {
  const trimmedLanguage = (className || '').replace(/language-/, '')
  let language, highlights, collapses

  if (
    !trimmedLanguage.includes('[') ||
    trimmedLanguage.indexOf('{') < trimmedLanguage.indexOf('[')
  ) {
    const [scopedLanguage, modifiers = ''] = trimmedLanguage.split('{')

    const [scopedHighlights, scopedCollapses] = modifiers.split('[')

    language = scopedLanguage
    highlights = scopedHighlights
    collapses = scopedCollapses
  } else {
    const [scopedLanguage, modifiers = ''] = trimmedLanguage.split('[')

    const [scopedCollapses, scopedHighlights] = modifiers.split('{')

    language = scopedLanguage
    highlights = scopedHighlights
    collapses = scopedCollapses
  }

  return {
    language: (language as any) || 'typescript',
    highlightRanges: getRanges(highlights?.replace('}', '') || ''),
    collapseRanges: getRanges(collapses?.replace(']', '') || '').map(range => ({
      ...range,
      isCollapsed: true,
    })),
  }
}

const findRange = <TRange extends Range | CollapseRange>(
  ranges: TRange[],
  num: number
): TRange | undefined => ranges.find(({ start, end }) => start <= num && end >= num)

export function CodeBlock(props: { children: string; className?: string }) {
  /*
    In MDX 2, we no longer get different components for rendering `inlineCode` and code blocks.
    This function returns us to our old behaviour, though a bit inelegantly
  */
  if (props.children.includes('\n')) {
    return <Code {...props} />
  }
  return <InlineCode {...props} />
}

export function Code({
  children,
  className,
  hovers,
}: {
  children: string
  className?: string
  hovers?: PlaygroundSnippet['hovers']
}) {
  const { language, highlightRanges, collapseRanges } = useMemo(
    () => parseClassName(className),
    [className]
  )

  const [collapseState, updateCollapseState] = useState<CollapseRange[]>(collapseRanges)
  const [preview, setPreview] = useState<{
    type: string
    left: number
    top: number
    above: boolean
  }>()
  function showType(element: HTMLElement, type: string) {
    const rect = element.getBoundingClientRect()
    const above = window.innerHeight - rect.bottom < 170
    setPreview({
      type,
      above,
      left: Math.max(12, Math.min(rect.left, window.innerWidth - 430)),
      top: above ? rect.top - 6 : rect.bottom + 6,
    })
  }

  useEffect(() => {
    updateCollapseState(collapseRanges)
  }, [collapseRanges])

  return (
    <Highlight
      prism={Prism}
      code={hovers ? children.trimEnd() : children.trim()}
      language={language}
      theme={theme}
    >
      {({ className, style, tokens: tokens, getLineProps, getTokenProps }) => {
        return (
          <div
            className={className}
            css={{
              ...style,
              backgroundColor: 'transparent',
            }}
          >
            {tokens.map((line, i) => {
              if (collapseState.find(({ start }) => start === i)?.isCollapsed) {
                return (
                  <button
                    key={i}
                    onClick={() => {
                      const updated = collapseState.map(item =>
                        item.start === i ? { ...item, isCollapsed: false } : item
                      )

                      updateCollapseState(updated)
                    }}
                    css={{
                      border: 'inherit',
                      background: 'var(--info-bg)',
                      ':hover': {
                        background: 'var(--warning-bg)',
                      },
                    }}
                  >
                    ...
                  </button>
                )
              }

              if (findRange(collapseState, i)?.isCollapsed) {
                return undefined
              }

              // Need to extract the key from lineProps, React not happy about spreading a key on an element
              const lineProps = getLineProps({ line, key: i })
              const { key, ...restLineProps } = lineProps
              const lineHovers = hovers?.filter(hover => hover.line === i)
              let column = 0
              return (
                <div
                  key={i}
                  {...restLineProps}
                  css={{
                    ...(findRange(highlightRanges, i) && {
                      backgroundColor: 'var(--info-bg)',
                      margin: '0 calc(-1 * var(--code-block-padding, 1.1em))',
                      padding: '0 var(--code-block-padding, 1.1em)',
                      borderLeft: '3px solid var(--info)',
                      marginRight: 'calc(-1 * var(--code-block-padding, 1em))',
                      paddingLeft: 'calc(var(--code-block-padding, 1.1em) - 3px)',
                    }),
                    ':before': {
                      content: `"${i + 1}"`,
                      width: 24,
                      display: 'inline-block',
                    },
                  }}
                >
                  {line.map((token, key) => {
                    // Fix for document field import
                    if (token.content === 'document' && token.types[0] === 'imports') {
                      token.types = ['imports']
                    }

                    // Need to extract the key from lineProps, React not happy about spreading a key on an element
                    const tokenProps = getTokenProps({ token, key })
                    const { key: k, children: text, ...restTokenProps } = tokenProps
                    const start = column
                    column += token.content.length
                    const annotations = lineHovers?.filter(
                      hover => hover.character >= start && hover.character + hover.length <= column
                    )
                    if (annotations?.length) {
                      let offset = 0
                      const parts = annotations.map(({ character, length, text: type }) => {
                        const from = character - start
                        const prefix = token.content.slice(offset, from)
                        offset = from + length
                        return (
                          <span key={character}>
                            {prefix}
                            <span
                              tabIndex={0}
                              aria-description={type}
                              css={{
                                cursor: 'help',
                                textDecoration: 'underline dotted',
                                textUnderlineOffset: '0.2em',
                              }}
                              onMouseEnter={event => showType(event.currentTarget, type)}
                              onMouseLeave={() => setPreview(undefined)}
                              onFocus={event => showType(event.currentTarget, type)}
                              onBlur={() => setPreview(undefined)}
                              onKeyDown={event => {
                                if (event.key === 'Escape') setPreview(undefined)
                              }}
                            >
                              {token.content.slice(from, offset)}
                            </span>
                          </span>
                        )
                      })
                      return (
                        <span key={key} {...restTokenProps}>
                          {parts}
                          {token.content.slice(offset)}
                        </span>
                      )
                    }
                    return (
                      <span key={key} {...restTokenProps}>
                        {text}
                      </span>
                    )
                  })}
                </div>
              )
            })}
            {preview && (
              <div
                role="tooltip"
                style={{ left: preview.left, top: preview.top }}
                css={{
                  position: 'fixed',
                  zIndex: 10,
                  transform: preview.above ? 'translateY(-100%)' : undefined,
                  maxWidth: 'min(26rem, calc(100vw - 24px))',
                  maxHeight: '10rem',
                  overflow: 'hidden',
                  padding: '0.625rem',
                  color: 'var(--text)',
                  background: 'var(--app-bg)',
                  border: '1px solid var(--border)',
                  borderRadius: 6,
                  whiteSpace: 'pre-wrap',
                  overflowWrap: 'anywhere',
                  pointerEvents: 'none',
                  userSelect: 'none',
                }}
              >
                {preview.type}
              </div>
            )}
          </div>
        )
      }}
    </Highlight>
  )
}

export function InlineCode({ children }: { children: ReactNode }) {
  return (
    <code
      css={{
        display: 'inline-block',
        color: 'var(--code)',
        background: 'var(--code-bg)',
        padding: '0 var(--space-medium)',
        margin: 0,
        border: '1px solid var(--border)',
        borderRadius: '5px',
        fontSize: '85%',
        fontFamily: 'var(--font-mono)',
        wordBreak: 'break-all',
      }}
    >
      {children}
    </code>
  )
}
