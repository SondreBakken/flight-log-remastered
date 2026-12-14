// @vitest-environment node
import { describe, expect, it } from 'vitest'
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
