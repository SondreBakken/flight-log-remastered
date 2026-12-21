// @vitest-environment node
import { spawnSync } from 'node:child_process'
import { cpSync, copyFileSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const REPO = join(__dirname, '..')
const SUBPROCESS_TIMEOUT_MS = 60_000
const STORE_FILE = 'src/lib/local-store/create-cached-store.ts'
const ORIGINAL_COMMIT_TAIL = '    value = next\n    write(next)'
// The guard applied in commit() before the in-memory value updates: the regression the
// write-guard checks exist to catch.
const GUARD_BEFORE_VALUE_UPDATE =
  '    const serialized = config.serialize(next)\n' +
  '    if (serialized.length > config.maxRawLength) {\n' +
  '      console.warn(config.describeOversized(next, config.maxRawLength))\n' +
  '      return\n' +
  '    }\n' +
  '    value = next\n' +
  '    write(next)'

let root: string

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'store-write-guard-'))
  cpSync(join(REPO, 'src'), join(root, 'src'), { recursive: true })
  cpSync(join(REPO, 'scripts'), join(root, 'scripts'), { recursive: true })
  copyFileSync(join(REPO, 'package.json'), join(root, 'package.json'))
  copyFileSync(join(REPO, 'tsconfig.json'), join(root, 'tsconfig.json'))
  symlinkSync(join(REPO, 'node_modules'), join(root, 'node_modules'))

  const storePath = join(root, STORE_FILE)
  const original = readFileSync(storePath, 'utf8')
  const mutated = original.replace(ORIGINAL_COMMIT_TAIL, GUARD_BEFORE_VALUE_UPDATE)
  expect(mutated).not.toBe(original)
  writeFileSync(storePath, mutated)
})

afterAll(() => {
  rmSync(root, { recursive: true, force: true })
})

// No --tsconfig flag: the copied tsconfig's `@/*` paths must resolve to the mutated copy.
function runScript(script: string) {
  return spawnSync(join(root, 'node_modules', '.bin', 'tsx'), [`scripts/${script}`], {
    cwd: root,
    encoding: 'utf8',
    timeout: SUBPROCESS_TIMEOUT_MS,
  })
}

describe('write-guard checks catch a guard applied before the in-memory update', () => {
  it.each([
    ['check-seen-trip-store.mts', 'FAIL - the in-memory value for this tab still updates for every pilot'],
    ['check-watermark-store.mts', 'FAIL - the in-memory value for this tab still advances for every pilot'],
  ])('%s fails', (script, failLine) => {
    const result = runScript(script)

    expect(result.stdout).toContain(failLine)
    expect(result.stdout).toContain('FAIL - 1 failure(s)')
    expect(result.status).toBe(1)
  }, SUBPROCESS_TIMEOUT_MS * 2)
})
