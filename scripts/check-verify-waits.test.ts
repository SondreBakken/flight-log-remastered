// @vitest-environment node
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const REPO = join(__dirname, '..')
const SUBPROCESS_TIMEOUT_MS = 60_000
const LIB_FILE = 'scripts/lib/verify-settle.ts'
const PROBE_LINE =
  'export const wait = (page: any) => page.waitForFunction(() => true, { timeout: 5 })\n'

let root: string

function makeScanRoot(probeExtension?: string): void {
  root = mkdtempSync(join(tmpdir(), 'verify-waits-'))
  mkdirSync(join(root, 'scripts', 'lib'), { recursive: true })
  writeFileSync(join(root, LIB_FILE), readFileSync(join(REPO, LIB_FILE)))
  if (probeExtension) {
    writeFileSync(join(root, 'scripts', 'lib', `probe.${probeExtension}`), PROBE_LINE)
  }
}

function runCheckVerifyWaits() {
  return spawnSync(
    join(REPO, 'node_modules', '.bin', 'tsx'),
    ['--tsconfig', join(REPO, 'tsconfig.json'), join(REPO, 'scripts', 'check-verify-waits.mts')],
    { cwd: root, encoding: 'utf8', timeout: SUBPROCESS_TIMEOUT_MS },
  )
}

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('check-verify-waits', () => {
  it('passes on the lib file alone', () => {
    makeScanRoot()
    const result = runCheckVerifyWaits()

    expect(result.stdout).toContain('PASS - 0 failure(s)')
    expect(result.status).toBe(0)
  })

  it.each(['mts', 'ts', 'tsx'])('fails a waitForFunction call site in a .%s file', (extension) => {
    makeScanRoot(extension)
    const result = runCheckVerifyWaits()

    expect(result.stdout).toContain(
      `scripts/lib/probe.${extension}:1: waitForFunction call site outside ${LIB_FILE}`,
    )
    expect(result.status).toBe(1)
  })
})
