import { Treelight } from '@treelight/core'
import githubLight from '@treelight/theme-github-light'
import { resolveLanguage, type Language } from './highlight-languages.ts'

type Token = { kind: 'html'; value: string }

export { languages, languagesInMarkdown, resolveLanguage } from './highlight-languages.ts'
export type { Language } from './highlight-languages.ts'

const languageLoaders = {
  css: () => import('@treelight/css/embedded'),
  html: () => import('@treelight/html/embedded'),
  javascript: () => import('@treelight/javascript/embedded'),
  json: () => import('@treelight/json/embedded'),
  markdown: () => import('@treelight/markdown/embedded'),
  tsx: () => import('@treelight/tsx/embedded'),
  typescript: () => import('@treelight/typescript/embedded'),
} satisfies Record<Language, () => Promise<unknown>>

export const extensionsToLang = new Map<string, Language>([
  ['css', 'css'],
  ['html', 'html'],
  ['js', 'javascript'],
  ['jsx', 'javascript'],
  ['json', 'json'],
  ['md', 'markdown'],
  ['ts', 'typescript'],
  ['tsx', 'tsx'],
  ['mjs', 'javascript'],
  ['cjs', 'javascript'],
  ['cts', 'typescript'],
  ['mts', 'typescript'],
])

const highlighter = new Treelight()
highlighter.registerTheme(githubLight)
for (const [language, load] of Object.entries(languageLoaders)) {
  highlighter.registerLanguage(language, load)
}

const loadedLanguages = new Set<Language>()

export async function loadLanguages(requestedLanguages: Iterable<string>): Promise<void> {
  await Promise.all(
    [...requestedLanguages].flatMap(language => {
      const supportedLanguage = resolveLanguage(language)
      if (supportedLanguage === undefined || loadedLanguages.has(supportedLanguage)) {
        return []
      }
      loadedLanguages.add(supportedLanguage)
      return highlighter.loadLanguage(supportedLanguage).catch((error: unknown) => {
        loadedLanguages.delete(supportedLanguage)
        throw error
      })
    })
  )
}

function toTokens(lines: string[]): Token[][] {
  return lines.map(html => [{ kind: 'html', value: html }])
}

export async function highlight(content: string, language: Language): Promise<Token[][]> {
  await loadLanguages([language])
  return toTokens(
    highlighter.highlightLinesSync(content, language, {
      theme: 'github-light',
    })
  )
}

export function highlightLoaded(content: string, language: Language): Token[][] {
  return toTokens(
    highlighter.highlightLinesSync(content, language, {
      theme: 'github-light',
    })
  )
}
