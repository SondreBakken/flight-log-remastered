import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Runs scripts/verify-feed.mts end to end against a stand-in browser and database, so a wait that
// looks outside `main`, or a scenario that drops its failure report, fails in `pnpm test` and not
// only in a live run. Like the app (src/app/page.tsx streams the feed inside <Suspense>), the
// stand-in page first puts each page's content in a hidden container outside `main`; its
// waitForFunction moves the content into `main` when the predicate is false and asks once more.

const TEST_USER_ID = 'test-user-id'
const FAILING_PILOT_ID = 555555
const FAILING_PILOT_MESSAGE = 'could not load recent flights for pilot 555555 (simulated for this check)'
const APP_URL = 'http://localhost:3000'
const TEST_USER_EMAIL = 'verify-feed-script@example.test'

type ResponseStub = { status: number; url: string }

type Options = {
  scenario4HasRows: boolean
  scenario4NeverSettles: boolean // keeps the scenario 4 content in the hidden container
  scenario4Responses: ResponseStub[] // emitted on the scenario 4 reload, besides the stubbed one
  scenario4NoticePilotLabel: 'link' | 'omitted' | 'unlinked' | 'wrong-href' // how the notice shows the failing pilot
}

type RouteHandler = (route: { fulfill: (response: { status: number }) => Promise<void> }) => unknown

const stand = vi.hoisted(() => ({
  options: undefined as unknown as Options,
  follows: [] as number[],
  signedIn: false,
  currentPath: '/',
  listeners: new Map<string, ((arg: unknown) => void)[]>(),
  routeHandler: undefined as unknown,
}))

function rowsHtml(trackLabels: string[]): string {
  const dates = ['1 May 2026', '28 Apr 2026']
  const cells = (label: string, date: string) =>
    `<tr><td>${date}</td><td>Ada</td><td></td><td></td><td></td><td>${label}</td></tr>`
  return `<table><tbody>${trackLabels.map((label, index) => cells(label, dates[index])).join('')}</tbody></table>`
}

function failedPilotsNoticeHtml(): string {
  const labels = {
    link: `<a href="/pilots/${FAILING_PILOT_ID}">Pilot ${FAILING_PILOT_ID}</a> — `,
    unlinked: `<span>Pilot ${FAILING_PILOT_ID}</span> — `,
    'wrong-href': `<a href="/pilots/search">Pilot ${FAILING_PILOT_ID}</a> — `,
    omitted: '',
  }
  return `<div>Some followed pilots could not be loaded: ${labels[stand.options.scenario4NoticePilotLabel]}${FAILING_PILOT_MESSAGE}</div>`
}

function contentHtml(): string {
  const links = `<a href="/pilots/search">Search for a pilot</a><a href="/pilots/900024">Browse a pilot's logbook</a><a href="/countries">Browse clubs by country</a>`
  if (!stand.signedIn) {
    const row = `<tr><td>9 Nov 2026</td><td><a href="/pilots/900002">Pilot Two</a></td><td>0:07</td><td>2.9</td><td><a href="/flights/9000002">View track</a></td></tr>`
    return `<section><h1>Recent flights</h1><table><tbody>${row}</tbody></table>${links}</section>`
  }
  if (stand.follows.length === 0) {
    return `<section><h1>Recent flights</h1><p>You are not following any pilots yet.</p>${links}</section>`
  }
  if (stand.follows.includes(FAILING_PILOT_ID)) {
    const feed = stand.options.scenario4HasRows ? rowsHtml(['View track']) : '<p>No recent flights from the pilots you follow.</p>'
    return `<section><h1>Recent flights</h1>${failedPilotsNoticeHtml()}${feed}</section>`
  }
  const labels = stand.follows.includes(4549) ? ['View track', 'none'] : ['none', 'none']
  return `<section><h1>Recent flights</h1>${rowsHtml(labels)}</section>`
}

const rebuild = (fn: (arg: unknown) => unknown) => new Function(`return (${fn.toString()})`)() as (arg: unknown) => unknown

function emit(event: string, arg: unknown): void {
  for (const listener of stand.listeners.get(event) ?? []) listener(arg)
}

function responseOf({ status, url }: ResponseStub) {
  return { status: () => status, url: () => url }
}

async function showNextPage(): Promise<void> {
  stand.currentPath = '/'
  history.pushState({}, '', '/')
  const header = `<header><a href="/pilots/search">Search</a><a href="/countries">Countries</a>${stand.signedIn ? `<span>${TEST_USER_EMAIL}</span>` : ''}</header>`
  document.body.innerHTML = `${header}<main></main><div id="S:0" hidden>${contentHtml()}</div>`
  if (!stand.follows.includes(FAILING_PILOT_ID) || stand.routeHandler === undefined) return
  await (stand.routeHandler as RouteHandler)({
    fulfill: async ({ status }) => emit('response', responseOf({ status, url: `${APP_URL}/api/pilots/${FAILING_PILOT_ID}/recent-flights` })),
  })
  for (const extra of stand.options.scenario4Responses) emit('response', responseOf(extra))
}

function moveStreamedContentIntoMain(): void {
  const hidden = document.getElementById('S:0')
  if (!hidden) return
  document.querySelector('main')!.append(...hidden.childNodes)
  hidden.remove()
}

vi.mock('pg', () => {
  class Client {
    async connect() {}
    async end() {}
    async query(sql: string, params: unknown[] = []) {
      if (sql.includes('insert into follows')) stand.follows = params[1] as number[]
      if (sql.includes('delete from follows')) stand.follows = []
      return { rows: sql.includes('select id from "user"') ? [{ id: TEST_USER_ID }] : [] }
    }
  }
  return { default: { Client } }
})

vi.mock('playwright', () => {
  const page = {
    on: (event: string, listener: (arg: unknown) => void) => {
      stand.listeners.set(event, [...(stand.listeners.get(event) ?? []), listener])
    },
    context: () => ({
      cookies: async () => (stand.signedIn ? [{ name: '__Secure-better-auth.session_token' }] : []),
    }),
    goto: async (target: string) => {
      if (target.includes('/api/auth/magic-link/verify')) stand.signedIn = true
      await showNextPage()
    },
    reload: showNextPage,
    url: () => `${APP_URL}${stand.currentPath}`,
    route: async (_pattern: string, handler: unknown) => {
      stand.routeHandler = handler
    },
    unroute: async () => {
      stand.routeHandler = undefined
    },
    waitForTimeout: async () => undefined,
    screenshot: async () => undefined,
    waitForFunction: async (fn: () => unknown) => {
      const predicate = rebuild(fn)
      if (predicate(undefined)) return
      if (!(stand.follows.includes(FAILING_PILOT_ID) && stand.options.scenario4NeverSettles)) moveStreamedContentIntoMain()
      if (!predicate(undefined)) throw new Error('stand-in timeout')
    },
    evaluate: async (fn: (arg: unknown) => unknown, arg: unknown) => rebuild(fn)(arg),
    locator: (selector: string) =>
      selector === 'html'
        ? { evaluate: async (fn: (arg: unknown) => unknown) => rebuild(fn)(document.documentElement) }
        : {
            nth: () => ({
              locator: () => ({
                nth: () => ({
                  click: async () => {
                    stand.currentPath = '/flights/1001428'
                    history.pushState({}, '', stand.currentPath)
                  },
                }),
              }),
            }),
          },
  }
  const browser = { newPage: async () => page, close: async () => undefined }
  return { chromium: { launch: async () => browser } }
})

class ExitCalled extends Error {
  constructor(readonly code: number | undefined) {
    super(`process.exit(${code})`)
  }
}

let logLines: string[]
let exitCodes: (number | undefined)[]
const originalArgv = process.argv

const DEFAULT_OPTIONS: Options = { scenario4HasRows: true, scenario4NeverSettles: false, scenario4Responses: [], scenario4NoticePilotLabel: 'link' }

async function runScript(options: Partial<Options> = {}) {
  stand.options = { ...DEFAULT_OPTIONS, ...options }
  vi.resetModules()
  // A variable specifier: tsconfig.json does not allow a literal `.mts` import specifier.
  const scriptPath = resolve(import.meta.dirname, 'verify-feed.mts')
  try {
    await import(/* @vite-ignore */ scriptPath)
  } catch (error) {
    if (!(error instanceof ExitCalled)) throw error
  }
}

const failedRequestsLines = () =>
  logLines.filter((line) => line.includes('failure-surfacing: no unexpected 4xx/5xx responses or failed requests'))

function responseFor(pilotId: number, status: number): ResponseStub {
  return { status, url: `${APP_URL}/api/pilots/${pilotId}/recent-flights` }
}

beforeEach(() => {
  logLines = []
  exitCodes = []
  stand.follows = []
  stand.signedIn = false
  stand.currentPath = '/'
  stand.listeners.clear()
  stand.routeHandler = undefined
  process.argv = ['node', 'script']
  vi.stubEnv('DATABASE_URL', 'postgres://stand-in')
  vi.spyOn(console, 'log').mockImplementation((...args) => void logLines.push(args.join(' ')))
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  vi.spyOn(process, 'exit').mockImplementation((code) => {
    exitCodes.push(code as number | undefined)
    throw new ExitCalled(code as number | undefined)
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  process.argv = originalArgv
  document.body.replaceChildren()
})

describe('verify-feed.mts when each page streams its content outside main before moving it in', () => {
  it('passes, and its link checks see the content in main', async () => {
    await runScript()

    expect(logLines).toContain('ok - empty state links to /pilots/search')
    expect(logLines).toContain('ok - signed-out home: links to /pilots/search')
    expect(logLines).toContain('ok - signed-out home: links to /countries')
    expect(logLines).toContain('ok - failure-surfacing: the failing pilot is identified by id in the notice')
    expect(logLines.filter((line) => line.startsWith('FAIL'))).toEqual([])
    expect(logLines.at(-1)).toBe('PASS - flight feed browser assertion passed')
    expect(exitCodes).toEqual([])
  })

  it('prints ok for the failed-requests line when only the stubbed 502 for the failing pilot was seen', async () => {
    await runScript()

    expect(failedRequestsLines()).toEqual([
      'ok - failure-surfacing: no unexpected 4xx/5xx responses or failed requests (saw: none)',
    ])
  })
})

describe('verify-feed.mts scenario 4 failing-pilot id check', () => {
  const ID_CHECK_FAIL = 'FAIL - failure-surfacing: the failing pilot is identified by id in the notice'

  it.each(['omitted', 'unlinked', 'wrong-href'] as const)(
    'prints FAIL and exits 1 when the notice shows the message but the Pilot label is %s',
    async (scenario4NoticePilotLabel) => {
      await runScript({ scenario4NoticePilotLabel })

      expect(logLines).toContain(ID_CHECK_FAIL)
      expect(exitCodes).toEqual([1])
    },
  )
})

describe('verify-feed.mts scenario 4 failed-request report', () => {
  const FAILING_4549 = responseFor(4549, 502)

  it('names a 502 for the working pilot in one FAIL line, fails the rows check and exits 1', async () => {
    await runScript({ scenario4HasRows: false, scenario4Responses: [FAILING_4549] })

    const lines = failedRequestsLines()
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatch(/^FAIL - /)
    expect(lines[0]).toContain(`502 ${FAILING_4549.url}`)
    expect(lines[0]).not.toContain(String(FAILING_PILOT_ID))
    expect(logLines).toContain("FAIL - failure-surfacing: the working pilot's flights still render — one failing pilot does not blank the feed")
    expect(exitCodes).toEqual([1])
  })

  it('prints that line when the scenario 4 feed never settles', async () => {
    await runScript({ scenario4NeverSettles: true, scenario4Responses: [FAILING_4549] })

    expect(logLines.filter((line) => line.startsWith('FAIL - failure-surfacing: the feed settles'))).toHaveLength(1)
    const lines = failedRequestsLines()
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain(`FAIL - `)
    expect(lines[0]).toContain(`502 ${FAILING_4549.url}`)
  })

  it('leaves out only the exact stubbed response: a 500 for the same URL is named', async () => {
    const extra = responseFor(FAILING_PILOT_ID, 500)
    await runScript({ scenario4Responses: [extra] })

    const lines = failedRequestsLines()
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatch(/^FAIL - /)
    expect(lines[0]).toContain(`500 ${extra.url}`)
    expect(lines[0]).not.toContain('502 ')
  })
})
