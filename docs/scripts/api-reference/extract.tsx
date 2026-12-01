import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { glob, mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises'
import { dirname, join, relative, sep } from 'node:path'
import { gzipSync } from 'node:zlib'
import Markdoc from '@markdoc/markdoc'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'
// @ts-expect-error The generator resolves this module from the configured Docsmill checkout.
import { getAliasedSymbol, getCoreDocsInfo, getSymbolIdentifier } from '@docsmill/extract-core'
// @ts-expect-error The generator resolves this module from the configured Docsmill checkout.
import { SimpleDeclaration } from 'docsmill-render'
// @ts-expect-error The generator resolves this module from the configured Docsmill checkout.
import { getDocsImpl } from 'docsmill-jsdoc'
// @ts-expect-error The generator resolves this module from the configured Docsmill checkout.
import { languages, loadLanguages } from 'docsmill-highlight'
import { DeclarationDocs, type JsDoc } from './render-docs.tsx'
import {
  apiReferencePath,
  type ApiCategory,
  type ApiDefinition,
  type ApiEntry,
  type ApiIndex,
  type ApiPackagePage,
} from '../../lib/api-reference/types.ts'

function packageSlug(name: string) {
  return name.replace(/^@/, '').replace('/', '--')
}

function pathFromNodeModules(file: string) {
  return file.split('/node_modules/').at(-1)!
}

function dependencyName(file: string) {
  const [first, second] = pathFromNodeModules(file).split('/')
  if (!file.includes('/node_modules/')) return 'Other declarations'
  return first.startsWith('@') ? `${first}/${second}` : first
}

const fileModuleName =
  /^(?:(?:typeof\s+)?import\(\s*)?["']?(?:\.{1,2}[\\/]|[\\/]|[a-z]:[\\/]|file:\/\/)/i

// The checker identifies file-backed modules by path. Use a namespace binding
// from the declarations as their label, while keeping the original symbol IDs.
function getNamespaceNames(program: ts.Program, modules: Set<ts.Symbol>) {
  const names = new Map<ts.Symbol, string>()
  const checker = program.getTypeChecker()
  function add(name: ts.Identifier) {
    const alias = checker.getSymbolAtLocation(name)
    if (!alias) return
    const symbol = getAliasedSymbol(alias, { program })
    if (modules.has(symbol) && !names.has(symbol)) names.set(symbol, name.text)
  }
  for (const file of program.getSourceFiles()) {
    if (!file.isDeclarationFile || program.isSourceFileDefaultLibrary(file)) continue
    for (const statement of file.statements) {
      if (ts.isImportDeclaration(statement)) {
        const bindings = statement.importClause?.namedBindings
        if (bindings && ts.isNamespaceImport(bindings)) add(bindings.name)
        if (bindings && ts.isNamedImports(bindings)) {
          for (const binding of bindings.elements) add(binding.name)
        }
      }
      if (
        ts.isExportDeclaration(statement) &&
        statement.exportClause &&
        ts.isNamespaceExport(statement.exportClause)
      ) {
        if (ts.isIdentifier(statement.exportClause.name)) add(statement.exportClause.name)
      }
    }
  }
  return names
}

function anchor(name: string, key: string) {
  const slug = name.replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '')
  const hash = createHash('sha256').update(key).digest('hex').slice(0, 10)
  return `api-${slug}-${hash}`
}

async function getEntrypoints(repo: string) {
  const packagesDirectory = join(repo, 'packages')
  const paths: Record<string, string[]> = {}
  const entrypoints = new Map<string, string>()
  for (const dir of await readdir(packagesDirectory)) {
    const root = join(packagesDirectory, dir)
    const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
    if (!manifest.name.startsWith('@keystone-6/') || manifest.private) continue
    for (const [entry, target] of Object.entries(manifest.exports ?? {})) {
      if (entry.endsWith('.json') || entry.endsWith('.js')) continue
      const name = entry === '.' ? manifest.name : `${manifest.name}/${entry.slice(2)}`
      const exportedFile = typeof target === 'string' ? target : (target as { types: string }).types
      const source = join(root, exportedFile.replace(/\.js$/, '.d.ts'))
      if (!existsSync(source)) {
        throw new Error(
          `Missing built declarations for ${name}. Run node_modules/.bin/preconstruct build from the Keystone root.`
        )
      }
      paths[name] = [source]
      if (!entry.startsWith('./___internal-')) {
        entrypoints.set(name, source)
      }
    }
  }
  return { paths, entrypoints }
}

async function getPlacements(docs: string, selectors: Map<string, ts.Symbol>) {
  const placements = new Map<ts.Symbol, { key: string; page: string; canonical: boolean }[]>()
  const content = join(docs, 'content/docs')
  const files = (await Array.fromAsync(glob('**/*.md', { cwd: content }))).sort()
  for (const file of files) {
    const page = file.split(sep).join('/').replace(/\.md$/, '')
    const root = Markdoc.parse(await readFile(join(content, file), 'utf8'), file)
    const keys = new Set<string>()
    for (const node of root.walk()) {
      if (node.tag !== 'api') continue
      const { symbol: key, canonical } = node.attributes
      if (node.inline) {
        throw new Error(
          `${file}:${(node.location?.start.line ?? 0) + 1}: Put the API tag on its own line`
        )
      }
      const symbol = selectors.get(key)
      if (canonical !== undefined && typeof canonical !== 'boolean') {
        throw new Error(
          `${file}:${(node.location?.start.line ?? 0) + 1}: canonical must be a boolean`
        )
      }
      if (!symbol || keys.has(key)) {
        const message = symbol ? 'Duplicate API tag' : 'Unknown API symbol'
        throw new Error(`${file}:${(node.location?.start.line ?? 0) + 1}: ${message} ${key}`)
      }
      keys.add(key)
      const list = placements.get(symbol) ?? []
      if (canonical && list[0]?.canonical) {
        throw new Error(
          `${file}:${(node.location?.start.line ?? 0) + 1}: The canonical API tag for ${key} is already on ${list[0].page}`
        )
      }
      const placement = { key, page, canonical: canonical === true }
      if (placement.canonical) list.unshift(placement)
      else list.push(placement)
      placements.set(symbol, list)
    }
  }
  return placements
}

function renderDeclaration(
  decl,
  exported: boolean,
  reference: (id: string, name: string) => React.ReactElement,
  linkTo: (id: string) => string | undefined
) {
  const components = {
    Docs: ({ docs }: { docs: JsDoc }) => <DeclarationDocs docs={docs} linkTo={linkTo} />,
    SymbolReference: ({ id, name }: { id: string; name: string }) => reference(id, name),
  }
  if (decl.kind === 'module' || decl.kind === 'namespace') {
    const entries = Object.entries(decl.exports) as [string, string][]
    return renderToStaticMarkup(
      <>
        {decl.kind === 'namespace' ? `namespace ${decl.name} {` : 'export {'}
        {entries.map(([name, id]) => (
          <div className="api-indent" key={name}>
            {reference(id, name)},
          </div>
        ))}
        {'}'}
      </>
    )
  }
  if (decl.kind === 'enum') {
    return renderToStaticMarkup(
      <>
        {`${decl.const ? 'const ' : ''}enum ${decl.name} {`}
        {(decl.members as string[]).map(id => (
          <div className="api-indent" key={id}>
            {reference(id, id)},
          </div>
        ))}
        {'}'}
      </>
    )
  }
  if (decl.kind === 'enum-member') {
    return renderToStaticMarkup(
      <>
        {decl.name}
        {decl.value === null ? '' : ` = ${JSON.stringify(decl.value)}`}
      </>
    )
  }
  return renderToStaticMarkup(
    <SimpleDeclaration decl={decl} isExported={exported} components={components} />
  )
}

// Give each supporting symbol one home. Starting with the placed and exported
// symbols keeps those definitions at the top level and prevents cycles.
function nestSymbols(
  symbols: ts.Symbol[],
  roots: Set<ts.Symbol>,
  outgoing: Map<ts.Symbol, ts.Symbol[]>
) {
  const unplaced = new Set(symbols.filter(symbol => !roots.has(symbol)))
  const topLevel: ts.Symbol[] = []
  const children = new Map<ts.Symbol, ts.Symbol[]>()
  for (const root of [...roots, ...unplaced]) {
    if (!roots.has(root) && !unplaced.delete(root)) continue
    topLevel.push(root)
    const queue = [root]
    for (const symbol of queue) {
      const related = (outgoing.get(symbol) ?? []).filter(target => unplaced.delete(target))
      if (related.length) {
        children.set(symbol, related)
        queue.push(...related)
      }
    }
  }
  return { topLevel, children }
}

export async function generate(repo: string, args: string[]) {
  const scope = args.find(arg => arg.startsWith('--scope='))?.slice(8) ?? 'dependencies'
  if (
    (scope !== 'keystone' && scope !== 'dependencies') ||
    args.some(arg => !arg.startsWith('--scope=') && arg !== '--measure')
  ) {
    throw new Error(
      'Usage: node scripts/api-reference/generate.mjs [--scope=keystone|dependencies] [--measure]'
    )
  }
  const start = performance.now()
  await loadLanguages(languages)
  const { paths, entrypoints } = await getEntrypoints(repo)
  const config = ts.getParsedCommandLineOfConfigFile(
    join(repo, 'tsconfig.json'),
    { paths },
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic(diagnostic) {
        throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'))
      },
    }
  )!
  const program = ts.createProgram({
    options: config.options,
    rootNames: [...entrypoints.values()],
  })
  const workspaceSource = program
    .getSourceFiles()
    .find(
      file =>
        !file.isDeclarationFile &&
        /^packages\/[^/]+\/src\//.test(relative(repo, file.fileName).split(sep).join('/'))
    )
  if (workspaceSource) {
    throw new Error(
      `Found a development declaration pointing to ${workspaceSource.fileName}. Run node_modules/.bin/preconstruct build from the Keystone root.`
    )
  }
  const checker = program.getTypeChecker()
  const roots = new Map<ts.Symbol, string>()
  const exports = new Map<string, ts.Symbol>()
  const publicNames = new Map<ts.Symbol, string[]>()
  for (const [entry, source] of entrypoints) {
    const module = checker.getSymbolAtLocation(program.getSourceFile(source)!)
    if (!module) continue // A CLI entrypoint can have no exports.
    roots.set(module, entry)
    for (const exported of checker.getExportsOfModule(module)) {
      const symbol = getAliasedSymbol(exported, { program })
      if (!symbol.declarations?.length) continue
      const key = `${entry}#${exported.name}`
      exports.set(key, symbol)
      const names = publicNames.get(symbol) ?? []
      names.push(key)
      publicNames.set(symbol, names)
    }
  }
  const docs = join(repo, 'docs')
  const rootsTime = performance.now()
  const owningPackage = (file: string) => {
    const match = /^packages\/([^/]+)\/dist\//.exec(relative(repo, file).split(sep).join('/'))
    return match ? `@keystone-6/${match[1]}` : undefined
  }
  const isStandardLibrary = (node: ts.Node) =>
    program.isSourceFileDefaultLibrary(node.getSourceFile())
  const isBuiltDeclaration = (node: ts.Node) => node.getSourceFile().isDeclarationFile
  const category = (symbol: ts.Symbol): ApiCategory => {
    if (symbol.declarations!.some(node => owningPackage(node.getSourceFile().fileName)))
      return 'keystone'
    return 'dependencies'
  }
  const graph = getCoreDocsInfo(
    roots,
    program,
    symbol =>
      symbol.declarations!.some(isStandardLibrary) ||
      !symbol.declarations!.some(isBuiltDeclaration) ||
      (scope === 'keystone' && category(symbol) === 'dependencies'),
    isBuiltDeclaration,
    node => getDocsImpl(node, { program })
  )
  const extracted = performance.now()
  const declarations: Map<ts.Symbol, { kind: string; docs: JsDoc }[]> = graph.accessibleSymbols
  const externalSymbols: Set<ts.Symbol> = graph.externalSymbols
  const fileModules = new Set<ts.Symbol>()
  for (const symbol of [...declarations.keys(), ...externalSymbols]) {
    if (fileModuleName.test(symbol.name) || symbol.declarations?.some(ts.isSourceFile)) {
      fileModules.add(symbol)
    }
  }
  const namespaceNames = getNamespaceNames(program, fileModules)
  const moduleLabels = new Map<string, string>()
  for (const symbol of fileModules) {
    const entrypoint = roots.get(symbol)
    const exportedName = publicNames.get(symbol)?.[0].split('#').at(-1)
    moduleLabels.set(
      getSymbolIdentifier(symbol),
      entrypoint
        ? `import(${JSON.stringify(entrypoint)})`
        : (exportedName ?? namespaceNames.get(symbol) ?? 'Module')
    )
  }
  const counts = { keystone: 0, dependencies: 0 }
  const groups = new Map<string, { category: ApiCategory; symbols: ts.Symbol[] }>()
  const names = new Map<string, string>()
  const packages = new Map<ts.Symbol, string>()
  const selectors = new Map(exports)
  for (const symbol of declarations.keys()) {
    if (roots.has(symbol)) continue
    const kind = category(symbol)
    counts[kind]++
    const files = symbol
      .declarations!.filter(isBuiltDeclaration)
      .map(node => node.getSourceFile().fileName)
    const packageName =
      kind === 'keystone'
        ? files.map(owningPackage).find(Boolean)!
        : dependencyName(files.find(file => file.includes('/node_modules/')) ?? files[0])
    const group = groups.get(packageName) ?? { category: kind, symbols: [] }
    packages.set(symbol, packageName)
    group.symbols.push(symbol)
    groups.set(packageName, group)
    const publicName = publicNames.get(symbol)?.[0].split('#').at(-1)
    const symbolId = getSymbolIdentifier(symbol)
    const name = publicName ?? moduleLabels.get(symbolId) ?? symbol.name
    names.set(symbolId, name)
    if (
      kind === 'keystone' &&
      !publicName &&
      !fileModules.has(symbol) &&
      /^[A-Za-z_$][\w$]*$/.test(name) &&
      !name.startsWith('__')
    ) {
      const declarationPath = files.find(file => owningPackage(file) === packageName)!
      const subpath = /\/dist\/declarations\/src\/(.+)\.d\.[cm]?ts$/.exec(declarationPath)?.[1]
      const qualified = checker.getFullyQualifiedName(symbol).replace(/^"[^"]+"\.?/, '')
      const key = `${packageName}/${subpath}#${qualified}`
      if (subpath && !selectors.has(key)) selectors.set(key, symbol)
    }
  }
  const placements = await getPlacements(docs, selectors)

  const fromTagged = { keystone: 0, dependencies: 0 }
  const outgoing = new Map<ts.Symbol, ts.Symbol[]>()
  const incoming: Map<ts.Symbol, Set<ts.Symbol>> = graph.symbolReferences
  for (const [target, users] of incoming) {
    for (const user of users) {
      const references = outgoing.get(user) ?? []
      references.push(target)
      outgoing.set(user, references)
    }
  }
  const reachable = new Set([...placements.keys()].filter(symbol => declarations.has(symbol)))
  for (const symbol of reachable) {
    if (!roots.has(symbol)) fromTagged[category(symbol)]++
    for (const target of outgoing.get(symbol) ?? []) reachable.add(target)
  }

  const locations = new Map<string, { page: string; id: string }>()
  const index: ApiIndex = { scope, packages: [] }
  const packageTrees = new Map<
    string,
    { topLevel: ts.Symbol[]; children: Map<ts.Symbol, ts.Symbol[]> }
  >()
  for (const [name, { category, symbols }] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
    const slug = packageSlug(name.toLowerCase().replaceAll(' ', '-'))
    symbols.sort(
      (a, b) =>
        Number(placements.has(b)) - Number(placements.has(a)) ||
        Number(publicNames.has(b)) - Number(publicNames.has(a)) ||
        names.get(getSymbolIdentifier(a))!.localeCompare(names.get(getSymbolIdentifier(b))!)
    )
    const entrySymbols = new Set(
      symbols.filter(
        symbol =>
          placements.has(symbol) ||
          publicNames.has(symbol) ||
          (category === 'dependencies' &&
            [...(incoming.get(symbol) ?? [])].some(user => packages.get(user) !== name))
      )
    )
    const tree = nestSymbols(symbols, entrySymbols, outgoing)
    const anchorIds = new Set<string>()
    function locate(symbol: ts.Symbol, parentPage: string) {
      const symbolId = getSymbolIdentifier(symbol)
      const [placement] = placements.get(symbol) ?? []
      const key =
        publicNames.get(symbol)?.[0] ??
        symbol
          .declarations!.filter(isBuiltDeclaration)
          .map(decl => {
            const file = decl.getSourceFile().fileName
            const qualified = checker.getFullyQualifiedName(symbol).replace(/^"[^"]+"\.?/, '')
            return `${file.includes('/node_modules/') ? pathFromNodeModules(file) : relative(repo, file)}:${qualified}:${decl.kind}`
          })
          .join('|')
      let id = anchor(names.get(symbolId)!, placement?.key ?? key)
      if (anchorIds.has(id)) id = `${id}-${symbolId}`
      anchorIds.add(id)
      if (locations.has(symbolId)) throw new Error(`Duplicate Docsmill symbol ID for ${key}`)
      const page = placement ? `/docs/${placement.page}` : parentPage
      locations.set(symbolId, { id, page })
      for (const child of tree.children.get(symbol) ?? []) {
        locate(child, parentPage)
      }
    }
    for (const symbol of tree.topLevel) locate(symbol, `${apiReferencePath}/${slug}`)
    packageTrees.set(slug, tree)
    index.packages.push({ name, category, count: symbols.length, slug })
  }

  const artifacts = new Map<string, unknown>()
  const inlinePages = new Map<string, Record<string, ApiDefinition>>()
  for (const [slug, { topLevel, children }] of packageTrees) {
    function renderSymbol(
      symbol: ts.Symbol,
      page: string,
      includeChildren: boolean
    ): ApiDefinition {
      const symbolId = getSymbolIdentifier(symbol)
      const { id } = locations.get(symbolId)!
      const exportedAs = publicNames.get(symbol) ?? []
      const linkTo = (target: string) => {
        const location = locations.get(target)
        if (location) return `${location.page === page ? '' : location.page}#${location.id}`
      }
      const reference = (target: string, name: string) => {
        const href = linkTo(target)
        const label = name === target ? (names.get(target) ?? name) : name
        const text = fileModuleName.test(label) ? (moduleLabels.get(target) ?? 'Module') : label
        return href ? <a href={href}>{text}</a> : <span className="api-token-symbol">{text}</span>
      }
      return {
        id,
        name: names.get(symbolId)!,
        exports: exportedAs,
        declarations: declarations.get(symbol)!.map(decl => ({
          html: renderDeclaration(decl, exportedAs.length > 0, reference, linkTo),
          docs: renderToStaticMarkup(<DeclarationDocs docs={decl.docs} linkTo={linkTo} />),
        })),
        related: includeChildren
          ? children.get(symbol)?.map(child => renderSymbol(child, page, true))
          : undefined,
      }
    }
    const byEntrypoint = new Map<string, ApiEntry[]>()
    for (const symbol of topLevel) {
      const symbolId = getSymbolIdentifier(symbol)
      const name = names.get(symbolId)!
      const location = locations.get(symbolId)!
      const href = `${location.page}#${location.id}`
      const inline = placements.get(symbol)
      for (const [i, placement] of (inline ?? []).entries()) {
        const definitions = inlinePages.get(placement.page) ?? {}
        const definition = renderSymbol(symbol, `/docs/${placement.page}`, false)
        definitions[placement.key] = {
          ...definition,
          id: i === 0 ? definition.id : anchor(name, placement.key),
          name: placement.key.split('#').at(-1)!,
          exports: definition.exports.includes(placement.key) ? [placement.key] : [],
        }
        inlinePages.set(placement.page, definitions)
      }
      const entrypoint = publicNames.get(symbol)?.[0].split('#')[0] ?? ''
      const entries = byEntrypoint.get(entrypoint) ?? []
      const referencePage = `${apiReferencePath}/${slug}`
      entries.push({
        name,
        href,
        definition: inline ? undefined : renderSymbol(symbol, referencePage, true),
        related: inline
          ? children.get(symbol)?.map(child => renderSymbol(child, referencePage, true))
          : undefined,
      })
      byEntrypoint.set(entrypoint, entries)
      for (const alias of publicNames.get(symbol)?.slice(1) ?? []) {
        const [module, aliasName] = alias.split('#')
        const aliases = byEntrypoint.get(module) ?? []
        aliases.push({ name: aliasName, href })
        byEntrypoint.set(module, aliases)
      }
    }
    const packagePage: ApiPackagePage = {
      groups: [...byEntrypoint]
        .sort(([a], [b]) => Number(!a) - Number(!b) || a.localeCompare(b))
        .map(([name, entries]) => ({
          name,
          entries: entries.sort((a, b) => a.name.localeCompare(b.name)),
        })),
    }
    artifacts.set(`packages/${slug}.json`, packagePage)
  }
  for (const [page, inline] of inlinePages) artifacts.set(`inline/${page}.json`, inline)
  // Readers use the index to discover the package files from the current run.
  artifacts.set('index.json', index)
  const output = join(docs, 'generated/api-reference')
  let bytes = 0
  let gzipBytes = 0
  let largestPageBytes = 0
  let largestPageGzipBytes = 0
  let inlineBytes = 0
  let unknownDeclarations = 0
  for (const decls of declarations.values()) {
    unknownDeclarations += decls.filter(decl => decl.kind === 'unknown').length
  }
  for (const [path, artifact] of artifacts) {
    const json = JSON.stringify(artifact)
    const size = Buffer.byteLength(json)
    const compressedSize = gzipSync(json).byteLength
    bytes += size
    gzipBytes += compressedSize
    if (path.startsWith('packages/')) {
      largestPageBytes = Math.max(largestPageBytes, size)
      largestPageGzipBytes = Math.max(largestPageGzipBytes, compressedSize)
    }
    if (path.startsWith('inline/')) inlineBytes += size
    if (!args.includes('--measure')) {
      const file = join(output, path)
      await mkdir(dirname(file), { recursive: true })
      const temporary = `${file}.${process.pid}.tmp`
      await writeFile(temporary, json)
      await rename(temporary, file)
    }
  }
  console.log(
    JSON.stringify(
      {
        scope,
        entrypoints: roots.size,
        programFiles: program.getSourceFiles().length,
        tagged: placements.size,
        ...counts,
        fromTagged,
        external: externalSymbols.size,
        dependencyPackages: index.packages.filter(pkg => pkg.category === 'dependencies').length,
        referencePages: packageTrees.size,
        unknownDeclarations,
        programMs: Math.round(rootsTime - start),
        extractionMs: Math.round(extracted - rootsTime),
        totalMs: Math.round(performance.now() - start),
        bytes,
        gzipBytes,
        largestPageBytes,
        largestPageGzipBytes,
        inlineBytes,
      },
      null,
      2
    )
  )
}
