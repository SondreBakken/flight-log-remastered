import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Drives the three verify scripts' negative probe (the page opened WITHOUT ?__verifyMap) against
// a stand-in browser, so a probe that passes on a page that never rendered fails in `pnpm test`
// and not only in a live run. Unless a scenario sets sectionText, the stand-in main page (the
// ?__verifyMap one) rejects its settle waits, so every script ends right after the probe: the
// sites-map exit code is therefore not proven here (scripts/verify-sites-map.test.ts runs it end to
// end). The negative page's waitForFunction resolves, so sites-map's wait for the fetched count passes.
// With sectionText set, getByText waits settle only for a pattern that matches that text, which is
// how the flown-sites one-site runs prove both of its settle waits accept the singular summary.

type Scenario = {
  buttonWaitRejects: boolean
  clickRejects: boolean
  renderRejects: boolean // the canvas wait (sites-map, gradient) or the section-text wait (flown-sites)
  handleSetDuringTail: boolean // set only when the page waits its 1000 ms tail
  sectionText?: string // the flown-sites section text: getByText settles only on a pattern matching it
}

const stand = vi.hoisted(() => ({
  scenario: undefined as Scenario | undefined,
  currentHandle: '',
  gotos: [] as string[],
}))

vi.mock('playwright', () => {
  function makePage() {
    let isNegative = false
    const rejectIf = (rejects: boolean) => (rejects ? Promise.reject(new Error('stand-in timeout')) : Promise.resolve())
    const settleWaitRejects = () => rejectIf(isNegative ? stand.scenario!.renderRejects : true)
    const textWaitRejects = (pattern: RegExp) => {
      const { sectionText } = stand.scenario!
      return sectionText === undefined ? settleWaitRejects() : rejectIf(!pattern.test(sectionText))
    }
    return {
      on: () => undefined,
      close: async () => undefined,
      screenshot: async () => undefined,
      locator: () => ({ count: async () => 0 }),
      goto: async (url: string) => {
        stand.gotos.push(url)
        isNegative = !url.includes('__verifyMap')
      },
      getByRole: () => ({
        waitFor: () => rejectIf(isNegative ? stand.scenario!.buttonWaitRejects : false),
        click: () => rejectIf(isNegative ? stand.scenario!.clickRejects : false),
      }),
      getByText: (pattern: RegExp) => ({ first: () => ({ waitFor: () => textWaitRejects(pattern) }) }),
      waitForSelector: settleWaitRejects,
      waitForFunction: () => rejectIf(!isNegative),
      waitForTimeout: async (ms: number) => {
        if (isNegative && ms === 1000 && stand.scenario!.handleSetDuringTail) {
          ;(window as unknown as Record<string, unknown>)[stand.currentHandle] = {}
        }
      },
      // Rebuilds the function from its source and runs it against the jsdom window, as
      // verify-feed.test.ts does for readRows: a wrong handle name or a closure over `handle`
      // fails here the way it would in the page.
      evaluate: async (fn: (arg: unknown) => unknown, arg: unknown) =>
        new Function('arg', `return (${fn.toString()})(arg)`)(arg),
    }
  }
  const browser = { newPage: async () => makePage(), close: async () => undefined }
  return { chromium: { launch: async () => browser } }
})

const HANDLES = ['__takeoffsMap', '__flightTrackMap', '__flownSitesMap'] as const
const NEVER_RENDERED_CANVAS = "the negative probe's page never rendered a map canvas"

const SCRIPTS = [
  { file: 'verify-sites-map.mts', handle: '__takeoffsMap' },
  { file: 'verify-track-gradient.mts', handle: '__flightTrackMap' },
  { file: 'verify-flown-sites.mts', handle: '__flownSitesMap' },
] as const

const RENDERED: Scenario = { buttonWaitRejects: false, clickRejects: false, renderRejects: false, handleSetDuringTail: false }

class ExitCalled extends Error {
  constructor(readonly code: number | undefined) {
    super(`process.exit(${code})`)
  }
}

let logLines: string[]
let errorLines: string[]
let exitCodes: (number | undefined)[]
const originalArgv = process.argv

async function runScript(file: string, handle: string, scenario: Scenario) {
  stand.scenario = scenario
  stand.currentHandle = handle
  vi.resetModules()
  // A variable specifier: tsconfig.json does not allow a literal `.mts` import specifier.
  const scriptPath = resolve(import.meta.dirname, file)
  try {
    await import(/* @vite-ignore */ scriptPath)
  } catch (error) {
    if (!(error instanceof ExitCalled)) throw error
  }
}

beforeEach(() => {
  logLines = []
  errorLines = []
  exitCodes = []
  stand.gotos = []
  process.argv = ['node', 'script']
  for (const handle of HANDLES) delete (window as unknown as Record<string, unknown>)[handle]
  vi.spyOn(console, 'log').mockImplementation((...args) => void logLines.push(args.join(' ')))
  vi.spyOn(console, 'error').mockImplementation((...args) => void errorLines.push(args.join(' ')))
  vi.spyOn(process, 'exit').mockImplementation((code) => {
    exitCodes.push(code as number | undefined)
    throw new ExitCalled(code as number | undefined)
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  process.argv = originalArgv
  document.body.textContent = ''
  for (const handle of HANDLES) delete (window as unknown as Record<string, unknown>)[handle]
  stand.scenario = undefined
})

describe('verify-sites-map.mts negative probe', () => {
  const NEVER_RENDERED: [string, Scenario][] = [
    ['the Map button is never visible', { ...RENDERED, buttonWaitRejects: true }],
    ['the Map click rejects', { ...RENDERED, clickRejects: true }],
    ['the canvas wait rejects', { ...RENDERED, renderRejects: true }],
  ]

  it.each(NEVER_RENDERED)('fails by name when %s', async (_name, scenario) => {
    await runScript('verify-sites-map.mts', '__takeoffsMap', scenario)

    const probeFails = logLines.filter((line) => line.startsWith('FAIL - ') && line.includes(NEVER_RENDERED_CANVAS))
    expect(probeFails).toHaveLength(1)
    expect(probeFails[0]).not.toContain('fetched "N takeoffs" count')
    expect(logLines.filter((line) => line.includes('window.__takeoffsMap stays undefined'))).toEqual([])
  })
})

describe('verify-track-gradient.mts negative probe when the page never rendered', () => {
  it('prints the diagnostics and exits 1 before the ?__verifyMap page opens', async () => {
    await runScript('verify-track-gradient.mts', '__flightTrackMap', { ...RENDERED, renderRejects: true })

    expect(errorLines).toEqual([`FAIL - ${NEVER_RENDERED_CANVAS}, within the timeout`])
    expect(logLines).toEqual(['bad responses: none', 'logs: none'])
    expect(exitCodes).toEqual([1])
    expect(stand.gotos.filter((url) => url.includes('__verifyMap'))).toEqual([])
  })
})

describe('verify-flown-sites.mts negative probe when the section never rendered', () => {
  it('fails by name and still opens the ?__verifyMap page', async () => {
    await runScript('verify-flown-sites.mts', '__flownSitesMap', { ...RENDERED, renderRejects: true })

    expect(
      logLines.filter(
        (line) => line.startsWith('FAIL - ') && line.includes("the negative probe's page never rendered the flown-sites section"),
      ),
    ).toHaveLength(1)
    expect(logLines.filter((line) => line.includes('window.__flownSitesMap stays undefined'))).toEqual([])
    expect(stand.gotos.filter((url) => url.includes('__verifyMap'))).toHaveLength(1)
  })
})

describe.each(SCRIPTS)('$file negative probe when the page rendered', ({ file, handle }) => {
  it('prints its FAIL line and not its ok line when the handle is set during the 1000 ms tail', async () => {
    await runScript(file, handle, { ...RENDERED, handleSetDuringTail: true })

    const output = [...logLines, ...errorLines]
    expect(output.filter((line) => line.startsWith(`FAIL - window.${handle} `))).toHaveLength(1)
    expect(output.filter((line) => line.startsWith(`ok - window.${handle} stays undefined`))).toEqual([])
  })

  it('prints its ok line and no negative-probe FAIL when the handle is absent', async () => {
    await runScript(file, handle, RENDERED)

    const output = [...logLines, ...errorLines]
    expect(
      output.filter((line) => line.startsWith(`ok - window.${handle} stays undefined on an ordinary navigation without ?__verifyMap`)),
    ).toHaveLength(1)
    expect(output.filter((line) => line.includes("the negative probe's page never rendered"))).toEqual([])
  })
})

describe('verify-flown-sites.mts on a page with exactly one matched site', () => {
  const ONE_SITE_TEXTS = ['1 site mapped', '1 site mapped, 2 takeoffs could not be located']

  it.each(ONE_SITE_TEXTS)('settles both waits on %j', async (sectionText) => {
    document.body.textContent = sectionText
    process.argv = ['node', 'script', 'http://localhost:3000/pilots/900024?__verifyMap']

    await runScript('verify-flown-sites.mts', '__flownSitesMap', { ...RENDERED, sectionText })

    const output = [...logLines, ...errorLines]
    expect(
      output.filter((line) => line.startsWith('ok - window.__flownSitesMap stays undefined on an ordinary navigation without ?__verifyMap')),
    ).toHaveLength(1)
    expect(output.filter((line) => line.includes("the negative probe's page never rendered"))).toEqual([])
    expect(output.filter((line) => line === 'ok - the flown-sites section resolves to one of its three states within the timeout')).toHaveLength(1)
    const summaryLines = output.filter((line) => line.startsWith('ok - the summary line matches'))
    expect(summaryLines).toHaveLength(1)
    expect(summaryLines[0]).not.toContain('MISSING')
  })
})
