import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const repo = fileURLToPath(new URL('../../../', import.meta.url))
const docsmill = resolve(process.env.DOCSMILL_PATH ?? join(repo, '../../docsmill'))
const extract = join(docsmill, 'packages/extract-core')
const site = join(docsmill, 'site')
const renderer = join(site, 'src/components/core')
if (!existsSync(join(extract, 'node_modules/@typescript/typescript6'))) {
  throw new Error(
    `Docsmill with installed dependencies is required. Set DOCSMILL_PATH (currently ${docsmill}).`
  )
}

const extractRequire = createRequire(join(extract, 'package.json'))
const siteRequire = createRequire(join(site, 'package.json'))
const browserRequire = createRequire(siteRequire.resolve('@treelight/browser'))
const temp = await mkdtemp(join(tmpdir(), 'keystone-docsmill-'))
const bundle = join(temp, 'generate.cjs')

try {
  await build({
    entryPoints: [fileURLToPath(new URL('./extract.tsx', import.meta.url))],
    outfile: bundle,
    bundle: true,
    platform: 'node',
    jsx: 'automatic',
    alias: {
      '@docsmill/extract-core': join(extract, 'src/index.ts'),
      'docsmill-jsdoc': join(site, 'src/extract/get-docs-impl.ts'),
      'docsmill-highlight': join(site, 'src/extract/highlight.ts'),
      'docsmill-hast': siteRequire.resolve('hast-util-to-jsx-runtime'),
      'docsmill-render': join(renderer, 'simple-declaration.tsx'),
    },
    plugins: [
      {
        name: 'docsmill-adapter',
        setup(builder) {
          // Keep the compiler on disk so it can locate its standard library declarations.
          builder.onResolve({ filter: /^(typescript|@typescript\/typescript6)$/ }, () => ({
            path: extractRequire.resolve('@typescript/typescript6'),
            external: true,
          }))
          builder.onResolve({ filter: /^react(-dom)?(\/.*)?$/ }, args => ({
            path: siteRequire.resolve(args.path),
            external: true,
          }))
          // Docsmill's Vite build supplies WASM URLs. Use the installed parser and
          // embedded language modules when running the same highlighter in Node.
          builder.onResolve({ filter: /^@treelight\/core$/ }, args => ({
            path: browserRequire.resolve(args.path),
            external: true,
          }))
          builder.onResolve({ filter: /^@treelight\/[^/]+\/browser$/ }, args => ({
            path: siteRequire
              .resolve(args.path.replace(/\/browser$/, '/embedded'))
              .replace(/\.cjs$/, '.js'),
            external: true,
          }))
          builder.onResolve({ filter: /^web-tree-sitter\/web-tree-sitter\.wasm\?url$/ }, () => ({
            path: browserRequire.resolve('web-tree-sitter/web-tree-sitter.wasm'),
            namespace: 'wasm-path',
          }))
          builder.onLoad({ filter: /.*/, namespace: 'wasm-path' }, args => ({
            contents: `export default ${JSON.stringify(args.path)}`,
          }))
          builder.onResolve({ filter: /^\.\/(syntax|indent)$/ }, args => {
            if (args.resolveDir !== renderer) return
            return { path: fileURLToPath(new URL('./syntax.tsx', import.meta.url)) }
          })
        },
      },
    ],
    logLevel: 'warning',
  })
  const { generate } = createRequire(import.meta.url)(bundle)
  await generate(repo, process.argv.slice(2))
} finally {
  await rm(temp, { recursive: true, force: true })
}
