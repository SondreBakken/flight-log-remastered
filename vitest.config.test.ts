// @vitest-environment node
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const REPO = __dirname
const HUNT_WORKTREE = join('.software-factory', 'hunt', 'bug-hunt', 'worktree')
const tempRoots: string[] = []

afterEach(() => {
  for (const root of tempRoots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function makeTempRoot(): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'vitest-exclude-')))
  tempRoots.push(root)
  return root
}

// Runs the collection step of `pnpm test` from `root` with this repo's config.
function listCollectedFiles(root: string, probes: string[]): string[] {
  for (const probe of probes) {
    const path = join(root, probe)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, "import { it } from 'vitest'\nit('probe', () => {})\n")
  }
  const output = execFileSync(
    join(REPO, 'node_modules', '.bin', 'vitest'),
    ['list', '--filesOnly', '--environment', 'node', '--config', join(REPO, 'vitest.config.mts')],
    { cwd: root, encoding: 'utf8' },
  )
  return output
    .split('\n')
    .filter((line) => line.trim() !== '')
    .sort()
}

describe('vitest exclude of agent-state directories', () => {
  it('collects only the checkout own tests, not those of nested agent-state checkouts', () => {
    const files = listCollectedFiles(makeTempRoot(), [
      'src/kept.test.ts',
      '.claude/worktrees/w/src/a.test.ts',
      '.software-factory/hunt/bug-hunt/worktree/src/a.test.ts',
      '.autopilot/w/src/a.test.tsx',
    ])
    expect(files).toEqual(['src/kept.test.ts'])
  })

  it('still collects its own tests when the checkout itself sits under an agent-state directory', () => {
    const root = join(makeTempRoot(), HUNT_WORKTREE)
    mkdirSync(root, { recursive: true })
    const files = listCollectedFiles(root, ['src/kept.test.ts', `${HUNT_WORKTREE}/src/a.test.ts`])
    expect(files).toEqual(['src/kept.test.ts'])
  })
})
