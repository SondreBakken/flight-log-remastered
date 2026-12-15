// @vitest-environment node
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const REPO = join(__dirname, '..')
const USAGE = 'usage: shot.mts <url> <out.png>'
const URL_ARG = 'http://localhost:1/'
const OUT_ARG = 'out.png'
// Never created: any browser launch fails and names this path in stderr.
const noBrowsersPath = join(tmpdir(), 'shot-test-no-browsers')

function runShot(args: string[]) {
  return spawnSync(join(REPO, 'node_modules', '.bin', 'tsx'), [join(REPO, 'scripts', 'shot.mts'), ...args], {
    encoding: 'utf8',
    env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: noBrowsersPath },
  })
}

describe('scripts/shot.mts argument check', () => {
  it.each([
    ['no arguments', []],
    ['URL only', [URL_ARG]],
    ['empty URL', ['', OUT_ARG]],
    ['empty output path', [URL_ARG, '']],
  ])('%s prints usage and exits 1 before any browser launch', (_name, args) => {
    const result = runShot(args)
    expect(result.stderr).toContain(USAGE)
    expect(result.status).toBe(1)
    expect(result.stderr).not.toContain(noBrowsersPath)
    expect(result.stdout).not.toContain('problems:')
  })

  it('both arguments reach the browser launch', () => {
    const result = runShot([URL_ARG, OUT_ARG])
    expect(result.stderr).not.toContain('usage:')
    expect(result.stderr).toContain(noBrowsersPath)
  })
})
