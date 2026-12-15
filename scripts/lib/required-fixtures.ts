import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// The scripts run and call process.exit at import, so they are read as text.
export function readRequiredFixtures(scriptName: string): string[] {
  const source = readFileSync(join(__dirname, '..', scriptName), 'utf8')
  const array = /const requiredFixtures = \[\n([\s\S]*?)\n\]/.exec(source)
  if (!array) return []
  const withoutComments = array[1]
    .split('\n')
    .filter((line) => !line.trim().startsWith('//'))
    .join('\n')
  return [...withoutComments.matchAll(/'(fixtures\/[^']+)'/g)].map((m) => m[1])
}
