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
