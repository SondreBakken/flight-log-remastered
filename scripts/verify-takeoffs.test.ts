import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Runs scripts/verify-takeoffs.mts against a stand-in browser. The page settles on a fetched
// count (unless a test sets the html) and never renders the later wind or distance states, so
// the script skips the wind navigations, still reaches the response report, and most other
// assertions FAIL: these tests read the 4xx/5xx response line, not the exit code.

type ResponseEvent = { status: number; url: string }

const stand = vi.hoisted(() => ({ responses: [] as { status: number; url: string }[], html: '' }))

const rebuild = (fn: (arg: unknown) => unknown) => new Function(`return (${fn.toString()})`)() as (arg: unknown) => unknown

vi.mock('playwright', () => {
  function makePage() {
    const handlers: Record<string, ((arg: unknown) => void)[]> = {}
    return {
      on: (event: string, handler: (arg: unknown) => void) => void (handlers[event] ??= []).push(handler),
      goto: async () => {
        document.body.innerHTML = stand.html
        for (const { status, url } of stand.responses) handlers.response?.forEach((handler) => handler({ status: () => status, url: () => url }))
      },
      waitForFunction: async (fn: (arg: unknown) => unknown, arg: unknown) => {
        if (!rebuild(fn)(arg)) throw new Error('stand-in timeout')
      },
      evaluate: async (fn: (arg: unknown) => unknown, arg: unknown) => rebuild(fn)(arg),
      getByRole: () => ({ fill: async () => undefined, check: async () => undefined }),
      url: () => 'http://localhost:3000/countries/160/takeoffs',
    }
  }
  const browser = { newPage: async () => makePage(), close: async () => undefined }
  return { chromium: { launch: async () => browser } }
})

class ExitCalled extends Error {}

let logLines: string[]
const originalArgv = process.argv

const APP_URL = 'http://localhost:3000'
const follows = (status: number): ResponseEvent => ({ status, url: `${APP_URL}/api/follows/takeoffs` })
const responseLine = () => logLines.find((line) => line.includes('no unexpected 4xx/5xx responses'))!

async function runScript(responses: ResponseEvent[], html = '<main>5 takeoffs</main>') {
  stand.responses = responses
  stand.html = html
  vi.resetModules()
  // A variable specifier: tsconfig.json does not allow a literal `.mts` import specifier.
  const scriptPath = resolve(import.meta.dirname, 'verify-takeoffs.mts')
  try {
    await import(/* @vite-ignore */ scriptPath)
  } catch (error) {
    if (!(error instanceof ExitCalled)) throw error
  }
}

beforeEach(() => {
  logLines = []
  process.argv = ['node', 'script']
  vi.spyOn(console, 'log').mockImplementation((...args) => void logLines.push(args.join(' ')))
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  vi.spyOn(process, 'exit').mockImplementation(() => {
    throw new ExitCalled()
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  process.argv = originalArgv
  document.body.innerHTML = ''
})

describe('verify-takeoffs.mts and the signed-out follows request', () => {
  it('accepts the expected 401 once per navigation', async () => {
    await runScript([follows(401), follows(401), follows(401), follows(401)])

    expect(responseLine()).toBe('ok - no unexpected 4xx/5xx responses (saw: none)')
  })

  it.each([
    ['a 401 for another path', { status: 401, url: `${APP_URL}/api/account/pilot-id` }],
    ['a 500 for the follows path', follows(500)],
  ])('still fails %s, naming only that response', async (_label, unexpected) => {
    await runScript([follows(401), unexpected])

    expect(responseLine()).toBe(`FAIL - no unexpected 4xx/5xx responses (saw: ${unexpected.status} ${unexpected.url})`)
  })
})

describe('verify-takeoffs.mts and a fetch-failure page', () => {
  const NORWAY_TAKEOFFS_URL = `${APP_URL}/api/countries/160/takeoffs`
  const lineContaining = (text: string) => logLines.find((line) => line.includes(text))!

  it.each([
    ['server returned 502', 'takeoffs for country 160: server returned 502', [{ status: 502, url: NORWAY_TAKEOFFS_URL }]],
    ['malformed response', 'takeoffs for country 160: malformed response', []],
    ['timeout', 'takeoffs for country 160: timed out waiting for a response', []],
    ['request failed', 'takeoffs for country 160: request failed', []],
  ])('settles on the %s message and reports the fetch-failure error state', async (_label, message, responses) => {
    await runScript(responses, `<main><h1>Norway takeoffs</h1><p>${message}</p></main>`)

    expect(lineContaining('the directory settles')).toMatch(/^ok - /)
    expect(lineContaining('fetch-failure error state')).toMatch(new RegExp(`^FAIL - .*${message}`))
  })

  it('reports the 502 collected while the page rendered the error', async () => {
    await runScript(
      [{ status: 502, url: NORWAY_TAKEOFFS_URL }],
      '<main><h1>Norway takeoffs</h1><p>takeoffs for country 160: server returned 502</p></main>',
    )

    expect(responseLine()).toBe(`FAIL - no unexpected 4xx/5xx responses (saw: 502 ${NORWAY_TAKEOFFS_URL})`)
  })
})
