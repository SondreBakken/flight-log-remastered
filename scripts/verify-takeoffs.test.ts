import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Runs scripts/verify-takeoffs.mts against a stand-in browser. The page settles on a fetched
// count and never renders the later wind or distance states, so the script skips the wind
// navigations, still reaches the response report, and most other assertions FAIL: these tests
// read the 4xx/5xx response line, not the exit code.

type ResponseEvent = { status: number; url: string }

const stand = vi.hoisted(() => ({ responses: [] as { status: number; url: string }[] }))

const rebuild = (fn: (arg: unknown) => unknown) => new Function(`return (${fn.toString()})`)() as (arg: unknown) => unknown

vi.mock('playwright', () => {
  function makePage() {
    const handlers: Record<string, ((arg: unknown) => void)[]> = {}
    return {
      on: (event: string, handler: (arg: unknown) => void) => void (handlers[event] ??= []).push(handler),
      goto: async () => {
        document.body.innerHTML = '<main>5 takeoffs</main>'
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

async function runScript(responses: ResponseEvent[]) {
  stand.responses = responses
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
