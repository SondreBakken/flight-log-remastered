import * as cheerio from 'cheerio'

// Every page on the site carries an `hp-nav` honeypot link: regenerated per request, off-screen,
// `rel='nofollow'`, `data-trap='1'` (see docs/flightlog-api.md). Match on these markers, not on
// where the trap happens to render, so a trap placed anywhere in the document is excluded.
export const HONEYPOT_SELECTOR = '.hp-nav, [data-trap], [rel="nofollow"]'

// Every page-shell parser loads through this, so the strip runs before any read: a trap node can
// then never reach a cell's text, an anchor count or an anchor pick. Fragment loads (a `<br>`
// line split of an already-stripped `.html()`) need no second strip.
export function loadFlightlogHtml(html: string): cheerio.CheerioAPI {
  const $ = cheerio.load(html)
  $(HONEYPOT_SELECTOR).remove()
  return $
}
