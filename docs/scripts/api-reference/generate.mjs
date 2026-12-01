import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const repo = fileURLToPath(new URL('../../../', import.meta.url))
const generated = join(repo, 'docs', 'generated')
await mkdir(generated, { recursive: true })
const temp = await mkdtemp(join(generated, '.docsmill-'))

try {
  const bundle = join(temp, 'generate.mjs')
  await build({
    entryPoints: [fileURLToPath(new URL('./extract.tsx', import.meta.url))],
    outfile: bundle,
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    jsx: 'automatic',
    logLevel: 'warning',
  })
  const { generate } = await import(pathToFileURL(bundle).href)
  await generate(repo, process.argv.slice(2))
} finally {
  await rm(temp, { recursive: true, force: true })
}
