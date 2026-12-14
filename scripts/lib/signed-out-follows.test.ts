import { describe, expect, it } from 'vitest'
import { isSignedOutFollowsConsoleError, isSignedOutFollowsResponse } from './signed-out-follows'

const APP_ORIGIN = 'http://localhost:4136'
const FOLLOWS_URL = `${APP_ORIGIN}/api/follows/takeoffs`
const TEXT_401 = 'Failed to load resource: the server responded with a status of 401 (Unauthorized)'
const TEXT_500 = 'Failed to load resource: the server responded with a status of 500 (Internal Server Error)'

describe('isSignedOutFollowsResponse', () => {
  it.each([
    ['the exact url', 401, FOLLOWS_URL, true],
    ['a query string', 401, `${FOLLOWS_URL}?x=1`, true],
    ['status 403', 403, FOLLOWS_URL, false],
    ['status 500', 500, FOLLOWS_URL, false],
    ['another origin', 401, 'http://localhost:3000/api/follows/takeoffs', false],
    ['the parent path', 401, `${APP_ORIGIN}/api/follows`, false],
    ['a longer path', 401, `${FOLLOWS_URL}/extra`, false],
    ['the path only in a query', 401, `${APP_ORIGIN}/other?next=/api/follows/takeoffs`, false],
    ['an unparseable url', 401, '', false],
  ])('%s', (_label, status, url, expected) => {
    expect(isSignedOutFollowsResponse({ status, url }, APP_ORIGIN)).toBe(expected)
  })
})

describe('isSignedOutFollowsConsoleError', () => {
  it.each([
    ['the 401 text at the accepted url', TEXT_401, FOLLOWS_URL, true],
    ['the 401 text at the accepted url with a query', TEXT_401, `${FOLLOWS_URL}?x=1`, true],
    ['an empty location url', TEXT_401, '', false],
    ['another path', TEXT_401, `${APP_ORIGIN}/api/account/pilot-id`, false],
    ['another origin', TEXT_401, 'http://localhost:3000/api/follows/takeoffs', false],
    ['the 500 text at the accepted url', TEXT_500, FOLLOWS_URL, false],
    ['a network failure at the accepted url', 'Failed to load resource: net::ERR_FAILED', FOLLOWS_URL, false],
  ])('%s', (_label, text, locationUrl, expected) => {
    expect(isSignedOutFollowsConsoleError({ text, locationUrl }, APP_ORIGIN)).toBe(expected)
  })
})
