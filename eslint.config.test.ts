// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ESLint } from 'eslint'

const eslint = new ESLint()
const BARE_FETCH = "export const r = fetch('https://flightlog.org')\n"

async function lintBareFetch(filePath: string) {
  const [result] = await eslint.lintText(BARE_FETCH, { filePath })
  return result.messages
}

describe('no-restricted-globals fetch ban', () => {
  it.each([
    'src/lib/flightlog/http-core.ts',
    'src/lib/flightlog/http.ts',
    'src/lib/flightlog/outbound-gate.test.ts',
    'src/lib/flightlog/nested/new-request.ts',
  ])('flags a bare fetch in %s', async (filePath) => {
    const messages = await lintBareFetch(filePath)
    expect(messages).toHaveLength(1)
    expect(messages[0].ruleId).toBe('no-restricted-globals')
    expect(messages[0].message).toContain('gatedFetch')
  })

  it.each([
    'src/lib/flightlog/outbound-gate.ts',
    'src/features/browse-flight-feed/fetch-pilot-feed.ts',
  ])('allows a bare fetch in %s', async (filePath) => {
    expect(await lintBareFetch(filePath)).toEqual([])
  })
})

describe('ignore list of agent-state directories', () => {
  const tempRoots: string[] = []
  afterEach(() => {
    for (const root of tempRoots.splice(0)) rmSync(root, { recursive: true, force: true })
  })

  it.each([
    '.claude/worktrees/w/src/a.ts',
    '.software-factory/hunt/bug-hunt/worktree/src/a.ts',
    '.autopilot/w/src/a.tsx',
  ])('ignores %s', async (filePath) => {
    expect(await eslint.isPathIgnored(filePath)).toBe(true)
  })

  it('does not ignore the checkout own source', async () => {
    expect(await eslint.isPathIgnored('src/app/page.tsx')).toBe(false)
  })

  it('keeps its own files when the checkout itself sits under an agent-state directory', async () => {
    const tempRoot = realpathSync(mkdtempSync(join(tmpdir(), 'eslint-ignore-')))
    tempRoots.push(tempRoot)
    const cwd = join(tempRoot, '.software-factory/hunt/bug-hunt/worktree')
    mkdirSync(cwd, { recursive: true })
    const nested = new ESLint({ cwd, overrideConfigFile: join(__dirname, 'eslint.config.mjs') })
    expect(await nested.isPathIgnored(join(cwd, 'src/kept.ts'))).toBe(false)
    expect(await nested.isPathIgnored(join(cwd, '.software-factory/hunt/bug-hunt/worktree/src/a.ts'))).toBe(true)
  })
})
