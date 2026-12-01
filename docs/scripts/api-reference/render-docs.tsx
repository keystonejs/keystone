import { Fragment } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'
// @ts-expect-error The generator resolves this module from the configured Docsmill checkout.
import { toJsxRuntime } from 'docsmill-hast'
// @ts-expect-error The generator resolves this module from the configured Docsmill checkout.
import type { getDocsImpl } from 'docsmill-jsdoc'

export type JsDoc = ReturnType<typeof getDocsImpl>

export function DeclarationDocs({
  docs,
  linkTo,
}: {
  docs: JsDoc
  linkTo: (id: string) => string | undefined
}) {
  if (!docs?.length) return null

  const render = (children: JsDoc) =>
    toJsxRuntime(
      { type: 'root', children },
      {
        Fragment,
        jsx,
        jsxs,
        passKeys: true,
        passNode: true,
        components: {
          a({ node, href, children, ...props }) {
            if (href?.startsWith('#symbol-')) {
              const target = linkTo(href.slice('#symbol-'.length))
              return target ? (
                <a {...props} href={target}>
                  {children}
                </a>
              ) : (
                <>{children}</>
              )
            }
            return (
              <a {...props} href={href}>
                {children}
              </a>
            )
          },
          img({ node, ...props }) {
            return <img {...props} loading="lazy" />
          },
          pre({ node, children }) {
            const tokens = node?.children[0]?.data?.tokens
            if (!Array.isArray(tokens)) return <pre>{children}</pre>
            return (
              <pre>
                <code>
                  {tokens.map((line: { kind: 'html' | 'text'; value: string }[], index: number) => (
                    <Fragment key={index}>
                      {index > 0 && '\n'}
                      {line.map((token, i) =>
                        token.kind === 'html' ? (
                          // Docsmill's highlighter escapes code before adding its markup.
                          <span key={i} dangerouslySetInnerHTML={{ __html: token.value }} />
                        ) : (
                          <Fragment key={i}>{token.value}</Fragment>
                        )
                      )}
                    </Fragment>
                  ))}
                </code>
              </pre>
            )
          },
        },
      }
    )

  return <div className="api-jsdoc">{render(docs)}</div>
}
