import { describe, expect, it } from 'vitest'
import { FLOWN_SITES_SETTLED_TEXT } from './flown-sites-summary'

describe('FLOWN_SITES_SETTLED_TEXT', () => {
  it.each([
    '1 site mapped',
    '1 site mapped, 2 takeoffs could not be located',
    '1 site mapped, 1 takeoff could not be located',
    '2 sites mapped',
    '0 sites mapped, 2 takeoffs could not be located',
    'Flown sites could not be loaded:',
    'No flights recorded yet: flown sites will appear once this pilot has logged flights.',
  ])('settles on %j', (text) => {
    expect(FLOWN_SITES_SETTLED_TEXT.test(text)).toBe(true)
  })

  it.each(['', 'Flown sites', 'No sites could be mapped for this pilot'])('does not settle on %j', (text) => {
    expect(FLOWN_SITES_SETTLED_TEXT.test(text)).toBe(false)
  })
})
