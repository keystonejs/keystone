import { notFound } from 'next/navigation'
import { readApiIndex, readApiPackagePage } from '../../lib/api-reference/read.ts'
import { apiReferencePath, type ApiPackage } from '../../lib/api-reference/types.ts'
import { ApiDefinition, ApiModule, ApiReferencedTypes } from './ApiDefinition.tsx'
import { DocsLayout } from './DocsLayout.tsx'
import { H1, H2 } from './Heading.tsx'

const number = new Intl.NumberFormat('en')

function PackageList({ packages }: { packages: ApiPackage[] }) {
  return (
    <ul>
      {packages.map(pkg => (
        <li key={pkg.name}>
          <a href={`${apiReferencePath}/${pkg.slug}`}>{pkg.name}</a>{' '}
          <small>({number.format(pkg.count)})</small>
        </li>
      ))}
    </ul>
  )
}

export async function ApiReferencePage({ path }: { path: string }) {
  const index = await readApiIndex()
  if (!path) {
    const keystone = index?.packages.filter(pkg => pkg.category === 'keystone') ?? []
    const dependencies = index?.packages.filter(pkg => pkg.category === 'dependencies') ?? []
    return (
      <DocsLayout noRightNav>
        <H1>API reference</H1>
        {index ? (
          <>
            <p>
              Type definitions from Keystone’s published package entry points. Definitions embedded
              in the docs link back to their pages.
            </p>
            <H2>Keystone packages</H2>
            <PackageList packages={keystone} />
            {!!dependencies.length && (
              <details className="api-package-group">
                <summary>Dependency types · {dependencies.length} packages</summary>
                <PackageList packages={dependencies} />
              </details>
            )}
          </>
        ) : (
          <p>
            Generate the local API reference with{' '}
            <code>node scripts/api-reference/generate.mjs</code> from the docs directory.
          </p>
        )}
      </DocsLayout>
    )
  }

  const pkg = index?.packages.find(pkg => pkg.slug === path)
  if (!pkg) notFound()
  const page = await readApiPackagePage(path)
  if (!page) notFound()
  const headings = page.groups.map(({ name }, i) => ({
    id: `exports-${i}`,
    depth: 2,
    label: name || (pkg.category === 'keystone' ? 'Supporting types' : 'Referenced types'),
  }))
  return (
    <DocsLayout headings={headings.length > 1 ? headings : []} noRightNav={headings.length <= 1}>
      <H1>{pkg.name}</H1>
      <p>{number.format(pkg.count)} definitions</p>
      {page.groups.map(({ name: specifier, entries }, i) => {
        const { id, label } = headings[i]
        const symbols = entries.map(({ name, href, definition, related }) =>
          definition ? (
            <ApiDefinition key={href} definition={definition} />
          ) : (
            <div key={`${href}:${name}`} className="api-placed-symbol">
              <code>
                {!!specifier && (
                  <>
                    <span className="api-token-keyword">export</span>
                    {' { '}
                  </>
                )}
                <a href={href}>{name}</a>
                {!!specifier && ' }'}
              </code>
              <ApiReferencedTypes types={related} />
            </div>
          )
        )
        return specifier ? (
          <ApiModule key={id} specifier={specifier} id={id}>
            {symbols}
          </ApiModule>
        ) : (
          <section key={id} className="api-module">
            {pkg.category === 'keystone' && <H2 id={id}>{label}</H2>}
            {symbols}
          </section>
        )
      })}
    </DocsLayout>
  )
}
