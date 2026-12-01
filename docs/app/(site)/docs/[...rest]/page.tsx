import { notFound } from 'next/navigation'
import Markdoc, { type Tag } from '@markdoc/markdoc'

import { reader } from '../../../../keystatic/reader.ts'
import { baseMarkdocConfig, type DocsMarkdocConfig } from '../../../../markdoc/config.ts'
import { groupApiModules } from '../../../../markdoc/api-modules.ts'
import { extractHeadings } from '../../../../markdoc/headings.ts'
import PageClient from './page-client.tsx'
import type { EntryWithResolvedLinkedFiles } from '@keystatic/core/reader'
import type keystaticConfig from '../../../../keystatic.config'
import { DocsLayout } from '../../../../components/docs/DocsLayout.tsx'
import { ApiReferencePage } from '../../../../components/docs/ApiReferencePage.tsx'
import { readApiIndex, readInlineApis } from '../../../../lib/api-reference/read.ts'
import { apiReferenceSlug } from '../../../../lib/api-reference/types.ts'
import { readPlayground } from '../../../../lib/read-playground.ts'
import { playgroundKey } from '../../../../lib/playground.ts'

export type Document = NonNullable<
  Pick<
    EntryWithResolvedLinkedFiles<(typeof keystaticConfig)['collections']['docs']>,
    'title' | 'description'
  > & {
    content: Tag
  }
>

export default async function DocPage({ params }) {
  const _params = await params
  const slug = _params.rest.join('/')
  if (slug === apiReferenceSlug || slug.startsWith(`${apiReferenceSlug}/`)) {
    return <ApiReferencePage path={slug.slice(apiReferenceSlug.length + 1)} />
  }

  const doc = await reader.collections.docs.read(slug, {
    resolveLinkedFiles: true,
  })
  if (!doc) return notFound()

  const nodes = Array.from(doc.content.node.walk())
  const hasApiTag = nodes.some(node => node.tag === 'api')
  const playgrounds = await Promise.all(
    nodes
      .filter(node => node.tag === 'playground')
      .map(async node => {
        const { example, view } = node.attributes
        return [playgroundKey(example, view), await readPlayground(example, view)] as const
      })
  )
  const markdocConfig: DocsMarkdocConfig = {
    ...baseMarkdocConfig,
    apiDefinitions: hasApiTag ? await readInlineApis(slug) : undefined,
    playgrounds: new Map(playgrounds),
  }
  const transformedDoc: Document = {
    ...doc,
    content: Markdoc.transform(doc.content.node, markdocConfig) as Tag,
  }
  if (hasApiTag) {
    transformedDoc.content.children = groupApiModules(transformedDoc.content.children)
  }

  const headings = [
    { id: 'title', depth: 1, label: transformedDoc.title },
    ...extractHeadings(transformedDoc.content),
  ]

  return (
    <DocsLayout
      headings={headings}
      noRightNav={hasApiTag && headings.length === 1}
      editPath={`docs/${slug}.md`}
    >
      <PageClient document={JSON.parse(JSON.stringify(transformedDoc))} />
    </DocsLayout>
  )
}

// Dynamic SEO page metadata
export async function generateMetadata({ params }) {
  const _params = await params
  const slug = _params.rest.join('/')
  if (slug === apiReferenceSlug || slug.startsWith(`${apiReferenceSlug}/`)) {
    const path = slug.slice(apiReferenceSlug.length + 1)
    const index = path ? await readApiIndex() : undefined
    const name = index?.packages.find(pkg => pkg.slug === path)?.name
    return { title: name ? `${name} - Keystone API Reference` : 'Keystone API Reference' }
  }
  const doc = await reader.collections.docs.read(slug)
  return {
    title: doc?.title ? `${doc.title} - Keystone 6 Documentation` : 'Keystone 6 Documentation',
    description: doc?.description,
  }
}

// Static HTML page generation for each document page
export async function generateStaticParams() {
  const [pages, apiIndex] = await Promise.all([reader.collections.docs.list(), readApiIndex()])
  pages.push(apiReferenceSlug)
  for (const pkg of apiIndex?.packages ?? []) {
    pages.push(`${apiReferenceSlug}/${pkg.slug}`)
  }
  return pages.map(page => ({ rest: page.split('/') }))
}
