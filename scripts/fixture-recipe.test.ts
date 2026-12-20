// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readRequiredFixtures } from './lib/required-fixtures'

const SCRIPTS = ['check-parsers.mts', 'check-scoring.mts']

function readRecipeOutputs(): string[] {
  const doc = readFileSync(join(__dirname, '..', 'docs', 'testing.md'), 'utf8')
  const section = doc.slice(doc.indexOf('\n## Fixtures'))
  const fence = /```bash\n([\s\S]*?)\n```/.exec(section)
  if (!fence) return []
  return fence[1]
    .split('\n')
    .filter((line) => !line.trim().startsWith('#'))
    .flatMap((line) => [...line.matchAll(/-o (fixtures\/\S+)/g)].map((m) => m[1]))
}

describe('docs/testing.md fixture recipe', () => {
  it.each(SCRIPTS)('writes every fixture %s requires', (scriptName) => {
    const requiredFixtures = readRequiredFixtures(scriptName)
    const recipeOutputs = readRecipeOutputs()

    expect(requiredFixtures.length).toBeGreaterThan(0)
    expect(recipeOutputs.length).toBeGreaterThan(0)
    expect(requiredFixtures.filter((f) => !recipeOutputs.includes(f))).toEqual([])
  })
})

describe('docs/testing.md pilot fixtures', () => {
  it('pins the two pilot ids the guide names', () => {
    const script = readFileSync(join(__dirname, 'check-parsers.mts'), 'utf8')
    const doc = readFileSync(join(__dirname, '..', 'docs', 'testing.md'), 'utf8')
    const section = doc.slice(doc.indexOf('\n## Fixtures'))
    const intro = section.slice(0, section.indexOf('```bash'))

    expect(script).toContain('flownSites.sites.length === 22')
    expect(script).toContain('email12677 ===')
    expect(intro).not.toMatch(/any pilot id/i)
    expect(intro).toContain('both ids are required')
    expect(intro).toContain('scripts/check-parsers.mts')
  })
})

describe('docs/testing.md check list', () => {
  it('lists every check:* script in package.json', () => {
    const doc = readFileSync(join(__dirname, '..', 'docs', 'testing.md'), 'utf8')
    const { scripts } = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8'))
    const checkScripts = Object.keys(scripts).filter((name) => name.startsWith('check:'))

    expect(checkScripts.length).toBeGreaterThan(0)
    expect(checkScripts.filter((name) => !new RegExp(`pnpm run ${name}\\s`).test(doc))).toEqual([])
  })
})
