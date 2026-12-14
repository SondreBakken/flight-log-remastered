// @vitest-environment node
import type { Browser } from 'playwright'
import { describe, expect, it } from 'vitest'
import { captureUrlScreenshot } from './screenshot'

type Reply = { status: number; url: string }
type Scenario = {
  // Replayed while goto is in flight, then the page URL becomes `landedOn`.
  duringGoto?: Reply[]
  landedOn: string
  // Replayed during the first waitForTimeout (the settle wait), after an optional navigation.
  duringSettle?: Reply[]
  navigateDuringSettleTo?: string
  pageErrors?: string[]
}

const PAGE_URL = 'http://127.0.0.1:4500/'

function standInBrowser(scenario: Scenario): Browser {
  let currentUrl = 'about:blank'
  let settled = false
  const listeners: Record<string, (arg: unknown) => void> = {}
  const emitReply = ({ status, url }: Reply) =>
    listeners.response({ status: () => status, url: () => url })

  const page = {
    on: (event: string, listener: (arg: unknown) => void) => {
      listeners[event] = listener
    },
    goto: async () => {
      scenario.duringGoto?.forEach(emitReply)
      currentUrl = scenario.landedOn
    },
    url: () => currentUrl,
    waitForSelector: async () => {},
    waitForTimeout: async () => {
      if (settled) return
      settled = true
      if (scenario.navigateDuringSettleTo) currentUrl = scenario.navigateDuringSettleTo
      scenario.duringSettle?.forEach(emitReply)
      scenario.pageErrors?.forEach((message) => listeners.pageerror({ message }))
    },
    setViewportSize: async () => {},
    evaluate: async () => ({ width: 1400, height: 1000 }),
    screenshot: async () => Buffer.alloc(0),
    close: async () => {},
  }
  return { newPage: async () => page } as unknown as Browser
}

async function capturedProblems(scenario: Scenario, url = scenario.landedOn) {
  const { badResponses } = await captureUrlScreenshot(standInBrowser(scenario), url, 'unused.png')
  return badResponses
}

describe('captureUrlScreenshot failed-response reporting', () => {
  it('lists a failed document on a non-localhost host that answers before goto resolves', async () => {
    const problems = await capturedProblems({
      landedOn: PAGE_URL,
      duringGoto: [{ status: 500, url: PAGE_URL }],
    })
    expect(problems).toEqual([`500 ${PAGE_URL}`])
  })

  it('follows a redirect to another origin and lists failures from the final origin after goto resolves', async () => {
    const landed = 'https://www.example.test/'
    const problems = await capturedProblems(
      {
        landedOn: landed,
        duringGoto: [
          { status: 301, url: 'http://example.test/' },
          { status: 500, url: landed },
        ],
        duringSettle: [{ status: 500, url: 'https://www.example.test/api/x' }],
      },
      'http://example.test/',
    )
    expect(problems).toEqual([`500 ${landed}`, '500 https://www.example.test/api/x'])
  })

  it('lists failures from the origin the page navigated to during the settle wait', async () => {
    const problems = await capturedProblems({
      landedOn: PAGE_URL,
      navigateDuringSettleTo: 'https://second.example.test/',
      duringSettle: [
        { status: 500, url: 'https://second.example.test/api/y' },
        { status: 500, url: `${PAGE_URL}api/z` },
      ],
    })
    expect(problems).toEqual(['500 https://second.example.test/api/y'])
  })

  it('omits failures from other origins and lists those from the captured origin on localhost', async () => {
    const landed = 'http://localhost:3000/'
    const problems = await capturedProblems({
      landedOn: landed,
      duringGoto: [
        { status: 404, url: 'https://tile.openstreetmap.org/1/1/1.png' },
        { status: 404, url: 'http://localhost:3001/x' },
        { status: 404, url: 'http://localhost.example.com/x' },
        { status: 404, url: 'http://localhost:3000/api/x' },
      ],
    })
    expect(problems).toEqual(['404 http://localhost:3000/api/x'])
  })

  it('lists status 400 and not status 399', async () => {
    const problems = await capturedProblems({
      landedOn: PAGE_URL,
      duringGoto: [
        { status: 399, url: `${PAGE_URL}a` },
        { status: 400, url: `${PAGE_URL}b` },
      ],
    })
    expect(problems).toEqual([`400 ${PAGE_URL}b`])
  })

  it('returns a page error on a non-localhost page with no failed responses', async () => {
    const problems = await capturedProblems({ landedOn: PAGE_URL, pageErrors: ['boom'] })
    expect(problems).toEqual(['pageerror: boom'])
  })
})
