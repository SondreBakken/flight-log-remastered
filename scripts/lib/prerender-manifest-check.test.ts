// @vitest-environment node
import { spawnSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  renameSync,
  rmSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { requireFreshPrerenderManifest } from './prerender-manifest-check'

const REPO = join(__dirname, '..', '..')
const ORIGINAL_CWD = process.cwd()
const SOURCE_SECONDS = 1000
const MANIFEST_SECONDS = 2000
const NEWER_THAN_MANIFEST_SECONDS = 3000
const SOURCE_ROOTS = ['src', 'scripts', 'next.config.ts', 'tsconfig.json', 'package.json', 'pnpm-lock.yaml']
const COUNTRY_PAGE = 'src/app/countries/[countryId]/page.tsx'
const tempRoots: string[] = []

afterEach(() => {
  process.chdir(ORIGINAL_CWD)
  for (const root of tempRoots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function failByThrowing(message: string): never {
  throw new Error(message)
}

function makeTempRoot(): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'prerender-guard-')))
  tempRoots.push(root)
  return root
}

function writeFileAt(root: string, relativePath: string, content: string): void {
  const path = join(root, relativePath)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
}

function listPaths(root: string, relativePath: string): string[] {
  const out = spawnSync('find', [relativePath], { cwd: root, encoding: 'utf8' })
  return out.stdout.split('\n').filter((line) => line !== '')
}

// Children are stamped before parents so stamping a directory is never undone by a later write.
function stampTree(root: string, relativePath: string, seconds: number): void {
  const paths = listPaths(root, relativePath).sort((a, b) => b.length - a.length)
  for (const path of paths) utimesSync(join(root, path), seconds, seconds)
}

function writeSources(root: string, files: Record<string, string>): void {
  for (const [path, content] of Object.entries(files)) writeFileAt(root, path, content)
  for (const source of SOURCE_ROOTS) stampTree(root, source, SOURCE_SECONDS)
  writeFileAt(root, '.next/prerender-manifest.json', '{"routes":{}}')
  utimesSync(join(root, '.next/prerender-manifest.json'), MANIFEST_SECONDS, MANIFEST_SECONDS)
}

function makeFullFixture(): string {
  const root = makeTempRoot()
  writeSources(root, {
    [COUNTRY_PAGE]: 'x',
    'src/app/lands/page.tsx': 'x',
    'src/index.ts': 'x',
    'scripts/check.mts': 'x',
    'next.config.ts': 'x',
    'tsconfig.json': '{}',
    'package.json': '{}',
    'pnpm-lock.yaml': '{}',
  })
  process.chdir(root)
  return root
}

function expectStale(): void {
  expect(() => requireFreshPrerenderManifest(failByThrowing)).toThrow('was modified after')
}

describe('requireFreshPrerenderManifest', () => {
  it('fails after a file is deleted when no other source root exists', () => {
    const root = makeTempRoot()
    writeSources(root, { 'src/app/page.tsx': 'x', 'src/app/other.tsx': 'x' })
    process.chdir(root)
    unlinkSync('src/app/page.tsx')
    expectStale()
  })

  it('fails after a file is moved into an existing directory, keeping its old mtime', () => {
    makeFullFixture()
    renameSync(COUNTRY_PAGE, 'src/app/lands/moved.tsx')
    expectStale()
  })

  it.each([
    ['a file deleted directly in src', () => unlinkSync('src/index.ts')],
    ['a file deleted directly in scripts', () => unlinkSync('scripts/check.mts')],
    ['all of src/app removed', () => rmSync('src/app', { recursive: true })],
    ['src/app renamed', () => renameSync('src/app', 'src/app2')],
  ])('fails after %s', (_label, change) => {
    makeFullFixture()
    change()
    expectStale()
  })

  it.each([
    ['a nested file', COUNTRY_PAGE],
    ['package.json', 'package.json'],
  ])('fails when %s is edited after the build', (_label, path) => {
    const root = makeFullFixture()
    utimesSync(join(root, path), NEWER_THAN_MANIFEST_SECONDS, NEWER_THAN_MANIFEST_SECONDS)
    expectStale()
  })

  it('passes on an unchanged tree even with a newer repo root and test output', () => {
    const root = makeFullFixture()
    writeFileAt(root, 'test-results/junit.xml', '<x/>')
    expect(() => requireFreshPrerenderManifest(failByThrowing)).not.toThrow()
  })

  it.each(SOURCE_ROOTS)('fails when %s is missing from the working tree', (missing) => {
    makeFullFixture()
    rmSync(missing, { recursive: true })
    // Restamp every remaining root so only the missing root can trip the guard.
    for (const source of SOURCE_ROOTS.filter((s) => s !== missing)) stampTree(process.cwd(), source, SOURCE_SECONDS)
    expect(() => requireFreshPrerenderManifest(failByThrowing)).toThrow(`${missing} missing from the working tree`)
  })
})

describe.each(['check-clubs-prerender', 'check-takeoffs-prerender'])('%s CLI', (script) => {
  function runInFixture(change: () => void) {
    makeFullFixture()
    change()
    return spawnSync(join(REPO, 'node_modules', '.bin', 'tsx'), [join(REPO, 'scripts', `${script}.mts`)], {
      cwd: process.cwd(),
      encoding: 'utf8',
    })
  }

  it('exits 1 when a route source was deleted', () => {
    const result = runInFixture(() => unlinkSync(COUNTRY_PAGE))
    expect(result.status).toBe(1)
    expect(result.stderr).toContain(`FAIL - ${script.replace('check-', 'check:')}:`)
    expect(result.stderr).toContain('was modified after')
    expect(result.stdout).not.toContain('routes under')
  })

  it('exits 1 when a listed root is missing', () => {
    const result = runInFixture(() => unlinkSync('next.config.ts'))
    expect(result.status).toBe(1)
    expect(result.stderr).toContain(`FAIL - ${script.replace('check-', 'check:')}:`)
    expect(result.stderr).toContain('next.config.ts missing from the working tree')
    expect(result.stdout).not.toContain('routes under')
  })
})
