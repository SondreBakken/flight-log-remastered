// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const SCRIPTS = ['check-parsers.mts', 'check-scoring.mts']

// The scripts run and call process.exit at import, so they are read as text.
function readRequiredFixtures(scriptName: string): string[] {
  const source = readFileSync(join(__dirname, scriptName), 'utf8')
  const array = /const requiredFixtures = \[\n([\s\S]*?)\n\]/.exec(source)
  if (!array) return []
  const withoutComments = array[1]
    .split('\n')
    .filter((line) => !line.trim().startsWith('//'))
    .join('\n')
  return [...withoutComments.matchAll(/'(fixtures\/[^']+)'/g)].map((m) => m[1])
}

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
