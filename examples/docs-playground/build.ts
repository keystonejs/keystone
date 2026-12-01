import { execFile } from 'node:child_process'
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { build, type BuildOptions } from 'esbuild'
import { parse, validate } from 'graphql'
import { createTwoslasher } from 'twoslash'
import ts from 'typescript'
import {
  createSystem,
  generateArtifacts,
  generatePrismaClient,
} from '@keystone-6/core/___internal-do-not-use-will-break-in-patch/artifacts'
import { generateTypes } from '../../packages/core/src/artifacts.ts'
import { createPlaygroundConfig, type ScenarioLists } from './src/config.ts'
import { extractSnippet } from './src/snippet.ts'

const exec = promisify(execFile)
const require = createRequire(import.meta.url)
const root = import.meta.dirname
const scenariosDir = path.join(root, 'scenarios')
const src = path.join(root, 'src')
const publicDir = path.resolve(root, '../../docs/public/_playground')
const checkOnly = process.argv.includes('--check')

async function optionalText(file: string) {
  try {
    return await readFile(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
}

async function prepare(name: string) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) throw new Error(`Invalid example ID: ${name}`)
  const cwd = path.join(scenariosDir, name)
  const schemaFile = path.join(cwd, 'schema.ts')
  const source = await readFile(schemaFile, 'utf8')
  extractSnippet(source, name)
  const {
    lists,
    database = 'sqlite',
    browser = true,
  } = (await import(pathToFileURL(schemaFile).href)) as {
    lists: ScenarioLists
    database?: 'sqlite' | 'postgresql'
    browser?: boolean
  }
  const system = createSystem(createPlaygroundConfig(lists, database))
  const defaultQuery = await optionalText(path.join(cwd, 'query.graphql'))
  if (defaultQuery) {
    const errors = validate(system.graphql.schemas.public, parse(defaultQuery))
    if (errors.length)
      throw new Error(`${name} query.graphql: ${errors.map(error => error.message).join('\n')}`)
  }
  const schemas = await generateArtifacts(cwd, system)
  await generateTypes(cwd, system)
  await generatePrismaClient(cwd, system, 'capture')
  return {
    name,
    cwd,
    system,
    schemas,
    defaultQuery,
    source,
    live: browser && database === 'sqlite',
  }
}

const names = (await readdir(scenariosDir, { withFileTypes: true }))
  .filter(entry => entry.isDirectory())
  .map(entry => entry.name)
const scenarios: Awaited<ReturnType<typeof prepare>>[] = []
for (let offset = 0; offset < names.length; offset += 4) {
  scenarios.push(...(await Promise.all(names.slice(offset, offset + 4).map(prepare))))
}

await exec(process.execPath, [require.resolve('typescript/bin/tsc'), '-p', root], {
  cwd: root,
}).catch((error: { stdout?: string; stderr?: string }) => {
  process.stderr.write(error.stdout ?? '')
  process.stderr.write(error.stderr ?? '')
  throw error
})
console.log(`Type-checked ${scenarios.length} docs example${scenarios.length === 1 ? '' : 's'}`)

const browser: BuildOptions = {
  absWorkingDir: root,
  bundle: true,
  format: 'esm',
  jsx: 'automatic',
  minify: true,
  target: 'es2024',
  define: { 'process.env.NODE_ENV': '"production"' },
  logOverride: { 'ignored-bare-import': 'silent' },
  loader: { '.wasm': 'file', '.ttf': 'file', '.woff': 'file', '.woff2': 'file' },
}

function html(title: string, script: string) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <style>html,body,#root { min-height:100%; margin:0 } body { font-family:system-ui,sans-serif }</style>
</head>
<body>
  <div id="root"><p role="status">Starting ${title}…</p></div>
  <script type="module" src="${script}.js"></script>
</body>
</html>\n`
}

if (!checkOnly) {
  const { options } = ts.getParsedCommandLineOfConfigFile(
    path.join(root, 'tsconfig.json'),
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic(diagnostic) {
        throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'))
      },
    }
  )!
  const twoslash = createTwoslasher({
    vfsRoot: root,
    tsModule: ts,
    compilerOptions: options,
    handbookOptions: { noErrorValidation: true },
  })
  const assets = path.join(publicDir, '_assets')
  const graphiqlDist = path.dirname(fileURLToPath(import.meta.resolve('@graphql-yoga/graphiql')))
  const graphiqlOutput = path.join(publicDir, '_graphiql')
  await Promise.all([
    mkdir(assets, { recursive: true }),
    mkdir(graphiqlOutput, { recursive: true }),
  ])
  await Promise.all([
    copyFile(path.join(graphiqlDist, '../LICENSE'), path.join(graphiqlOutput, 'LICENSE')),
    copyFile(path.join(graphiqlDist, 'style.css'), path.join(graphiqlOutput, 'style.css')),
    copyFile(
      path.join(graphiqlDist, 'yoga-graphiql.es.js'),
      path.join(graphiqlOutput, 'yoga-graphiql.es.js')
    ),
    copyFile(
      fileURLToPath(import.meta.resolve('@sqlite.org/sqlite-wasm/sqlite3.wasm')),
      path.join(assets, 'sqlite3.wasm')
    ),
  ])
  const entries = new Map<string, { body: string; directory: string }>()
  for (const { name, cwd, system, schemas, defaultQuery, source, live } of scenarios) {
    const outdir = path.join(publicDir, name)
    await mkdir(outdir, { recursive: true })
    const filename = `// @filename: scenarios/${name}/schema.ts\n`
    const result = twoslash(`${filename}${source}`, 'ts')
    const hasFilename = result.code.startsWith(filename)
    const snippet = extractSnippet(
      hasFilename ? result.code.slice(filename.length) : result.code,
      name,
      result.hovers.map(({ line, character, length, text }) => ({
        line: line - Number(hasFilename),
        character,
        length,
        text: text.replace(/import\(["'](?:[\\/]|\.{1,2}[\\/]|[a-z]:[\\/])[^"']+["']\)\.?/gi, ''),
      }))
    )
    await Promise.all([
      writeFile(path.join(outdir, 'schema.json'), JSON.stringify(snippet)),
      writeFile(path.join(outdir, 'schema.prisma'), schemas.prisma),
      writeFile(path.join(outdir, 'schema.graphql'), schemas.graphql),
    ])
    if (!live) continue

    const paths = system.getPaths(cwd)
    const [{ stdout: schemaSql }, seed] = await Promise.all([
      exec(
        process.execPath,
        [
          require.resolve('prisma/build/index.js'),
          'migrate',
          'diff',
          '--config',
          path.join(root, 'prisma.config.ts'),
          '--from-empty',
          '--to-schema',
          paths.schema.prisma,
          '--script',
        ],
        { cwd }
      ),
      optionalText(path.join(cwd, 'seed.sql')),
    ])
    if (!schemaSql.trim()) throw new Error(`Prisma produced no database schema for ${name}`)
    const setupSql = `${schemaSql}\n${seed ?? ''}`
    const db = new DatabaseSync(':memory:')
    try {
      db.exec(setupSql)
    } catch (error) {
      throw new Error(`Invalid seed for ${name}`, { cause: error })
    } finally {
      db.close()
    }

    const views = await Promise.all(
      [...system.adminMeta.views].map(async ([specifier, id]) => ({
        specifier: specifier.startsWith('.') ? path.resolve(cwd, specifier) : specifier,
        id: await id,
      }))
    )
    entries.set(`${name}/admin`, {
      directory: cwd,
      body: [
        `import { startAdmin } from ${JSON.stringify(path.join(src, 'admin.tsx'))};`,
        ...views.map(
          ({ specifier }, i) => `import * as view${i} from ${JSON.stringify(specifier)};`
        ),
        `startAdmin({${views.map(({ id }, i) => `${JSON.stringify(id)}:view${i}`).join(',')}});`,
      ].join('\n'),
    })
    entries.set(`${name}/worker`, {
      directory: cwd,
      body: [
        `import { startWorker } from ${JSON.stringify(path.join(src, 'worker.ts'))};`,
        'import { lists } from "./schema.ts";',
        `import * as prisma from ${JSON.stringify(`${paths.prisma}.ts`)};`,
        `startWorker(self, lists, prisma, ${JSON.stringify(setupSql)}, ${JSON.stringify(defaultQuery)});`,
      ].join('\n'),
    })
    await Promise.all([
      writeFile(path.join(outdir, 'admin.html'), html('Keystone Admin UI', './admin')),
      writeFile(path.join(outdir, 'graphiql.html'), html('GraphiQL', '../_assets/graphiql')),
    ])
  }
  await build({
    ...browser,
    outdir: publicDir,
    splitting: true,
    chunkNames: '_assets/[name]-[hash]',
    entryPoints: [
      ...[...entries.keys()].map(out => ({ in: `playground:${out}`, out })),
      { in: path.join(src, 'graphiql.ts'), out: '_assets/graphiql' },
    ],
    plugins: [
      {
        name: 'playground-entries',
        setup(builder) {
          const wasmFiles = new Map<string, string>()
          builder.onResolve({ filter: /^playground:/ }, args => ({
            path: args.path.slice('playground:'.length),
            namespace: 'playground',
          }))
          builder.onLoad({ filter: /.*/, namespace: 'playground' }, ({ path: entry }) => {
            const { body, directory } = entries.get(entry)!
            return { contents: body, loader: 'ts', resolveDir: directory }
          })
          // The document field's Markdown parser needs the DOM-free decoder in a worker.
          builder.onResolve({ filter: /^decode-named-character-reference$/ }, args => ({
            path: createRequire(args.importer).resolve(args.path),
          }))
          // Prisma loads its compiler on demand. Service workers only allow static imports.
          builder.onLoad(
            { filter: /[\\/]generated[\\/]prisma[\\/]internal[\\/]class\.ts$/ },
            async ({ path: file }) => {
              const imports: string[] = []
              const source = await readFile(file, 'utf8')
              const contents = source.replace(
                /await import\(["'](\.\/query_compiler_[^"']+)["']\)/g,
                (_, specifier: string) => {
                  const binding = `compilerModule${imports.length}`
                  imports.push(`import * as ${binding} from ${JSON.stringify(specifier)};`)
                  return binding
                }
              )
              return {
                contents: [...imports, contents].join('\n'),
                loader: 'ts',
                resolveDir: path.dirname(file),
              }
            }
          )
          builder.onResolve({ filter: /\.wasm\?module$/ }, args => {
            const file = args.path.slice(0, -'?module'.length)
            const filename = path.basename(file)
            wasmFiles.set(filename, path.resolve(args.resolveDir, file))
            return { path: filename, namespace: 'prisma-wasm' }
          })
          builder.onLoad({ filter: /.*/, namespace: 'prisma-wasm' }, async ({ path: file }) => {
            await copyFile(wasmFiles.get(file)!, path.join(assets, file))
            return {
              contents: `export default fetch(new URL(${JSON.stringify(`../_assets/${file}`)}, self.registration.scope)).then(response => response.arrayBuffer()).then(WebAssembly.compile);`,
            }
          })
        },
      },
    ],
  })
  console.log(`Built ${entries.size / 2} browser playgrounds`)
}
