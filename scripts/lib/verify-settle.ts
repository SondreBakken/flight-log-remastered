import type { Page } from 'playwright'

// Shared by scripts/verify-track-hover.mts, verify-track-gradient.mts, verify-scoring.mts,
// verify-sites-map.mts and verify-flown-sites.mts: each drives a real MapLibre map handle exposed only behind
// ?__verifyMap and needs the same boolean settle gate (the handle exists and its source has
// actually finished loading, waitForMapSettled), the same paint-idle wait once settled
// (waitForPaintIdle, kept separate since sites-map never paint-idles and scoring's tail differs
// from hover/gradient's), and the same four page listeners (collectPageDiagnostics). Gradient,
// sites-map and flown-sites also share the negative probe (probeHandleWithoutParam), which
// asserts the handle stays undefined without ?__verifyMap only after the caller's render signal appeared (a map canvas, or flown-sites' section text). Previously
// copy-pasted, with drift risk, across the scripts. verify-shot.mts has a similar wait but is
// not one of them: it settles on TWO sources (flight-track and osm) conjoined, which
// waitForMapSettled's single-sourceId signature does not cover, and it has no source-exists
// guard, which is harmless because that script never asserts on console errors — it, along with
// verify-takeoffs.mts and verify-feed.mts, instead uses waitForCondition below (as does
// verify-sites-map.mts, besides waitForMapSettled), which hides
// Playwright's waitForFunction(fn, arg, options) three-arg contract behind a single
// argument-free predicate, so its call sites can't drop the arg position and silently inherit
// the page's default 30s timeout. Three of verify-takeoffs.mts's waits need a real arg rather than
// an argument-free predicate; they use waitForConditionWithArg below for that.

type MapHandle = '__flightTrackMap' | '__takeoffsMap' | '__flownSitesMap'

/**
 * The definitive settle condition every caller above needs: the window map handle exists AND
 * the named source has actually finished loading, not just "the canvas element is in the DOM."
 * The source's existence is checked first: the app exposes the handle right after creating the
 * map but adds the source later, and isSourceLoaded on a missing source fires a MapLibre error
 * the scripts that assert on console errors count as a failure. getSource throws without a style,
 * so the style is checked before it.
 * handle and sourceId are passed in as waitForFunction arguments, not read from an outer
 * closure variable, since this callback serializes into the browser context and only its
 * arguments cross that boundary intact.
 */
export function waitForMapSettled(page: Page, { handle, sourceId }: { handle: MapHandle; sourceId: string }): Promise<boolean> {
  return page
    .waitForFunction(
      ({ handle, sourceId }) => {
        const map = window[handle]
        if (!map?.style || map.getSource(sourceId) === undefined) return false
        return map.isSourceLoaded(sourceId) === true
      },
      { handle, sourceId },
      { timeout: 20000 },
    )
    .then(() => true)
    .catch(() => false)
}

/**
 * The only place the arg position of Playwright's waitForFunction(pageFunction, arg, options)
 * is always `undefined`: predicate goes in as an argument-free pageFunction, undefined in the
 * arg position, { timeout: timeoutMs } in the options position. waitForConditionWithArg below
 * is the sibling for predicates that need a real arg instead. Resolves true if predicate becomes
 * truthy within timeoutMs, false on timeout — mirrors waitForMapSettled, never throws.
 */
export function waitForCondition(page: Page, predicate: () => boolean | undefined, timeoutMs: number): Promise<boolean> {
  return page
    .waitForFunction(predicate, undefined, { timeout: timeoutMs })
    .then(() => true)
    .catch(() => false)
}

/**
 * waitForCondition's sibling for predicates that need a real arg (not just `undefined`) in
 * Playwright's waitForFunction(pageFunction, arg, options) arg position — the arg is serialized
 * across the page-function boundary, so A must be a serializable value. Resolves true if
 * predicate becomes truthy within timeoutMs, false on timeout — mirrors waitForCondition, never
 * throws.
 */
export function waitForConditionWithArg<A>(
  page: Page,
  predicate: (arg: A) => boolean | undefined,
  arg: A,
  timeoutMs: number,
): Promise<boolean> {
  return page
    .waitForFunction(predicate as (arg: unknown) => boolean | undefined, arg, { timeout: timeoutMs })
    .then(() => true)
    .catch(() => false)
}

/**
 * The negative direction of the ?__verifyMap gate, on a page opened WITHOUT the param: the
 * window handle must stay undefined. "Undefined" is only meaningful if the map had a chance to
 * render first: on a page that never rendered (dead server, no hydration, a flight with zero
 * track points) the handle is vacuously undefined and the check proves nothing about the gate.
 * waitForRender signals a page that never rendered by rejecting; only this helper catches it and
 * returns 'never-rendered', so each caller picks its own report-or-exit policy. The 1000 ms
 * tail lets a handle assigned in a client effect after the render signal show up before the read.
 * handle is passed as the evaluate argument because only arguments cross into the page.
 */
export async function probeHandleWithoutParam(
  page: Page,
  { handle, waitForRender }: { handle: MapHandle; waitForRender: () => Promise<unknown> },
): Promise<'never-rendered' | 'handle-exposed' | 'handle-absent'> {
  const rendered = await waitForRender().then(
    () => true,
    () => false,
  )
  if (!rendered) return 'never-rendered'
  await page.waitForTimeout(1000)
  const isExposed = await page.evaluate((handle) => window[handle] !== undefined, handle)
  return isExposed ? 'handle-exposed' : 'handle-absent'
}

/**
 * isSourceLoaded only reports that the source's data parsed and indexed, not that MapLibre has
 * actually PAINTED a frame with it. Waits for the map's own 'idle' signal that no further
 * rendering is queued (with a swallowed 15s fallback for a map that never reaches idle), then
 * an additional settling tail whose length is caller-specific.
 */
export async function waitForPaintIdle(page: Page, { handle, tailMs }: { handle: MapHandle; tailMs: number }): Promise<void> {
  await page
    .evaluate(
      (handle) =>
        new Promise<void>((resolve) => {
          const map = window[handle]
          if (!map || map.loaded()) return resolve()
          map.once('idle', () => resolve())
          setTimeout(resolve, 15000)
        }),
      handle,
    )
    .catch(() => {})
  await page.waitForTimeout(tailMs)
}

/**
 * The four listeners every one of these scripts wires up on a fresh page: console and
 * pageerror into `logs`, bad HTTP responses and failed requests into `bad`.
 */
export function collectPageDiagnostics(page: Page): { logs: string[]; bad: string[] } {
  const logs: string[] = []
  const bad: string[] = []
  page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`))
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}\n${e.stack?.split('\n').slice(0, 4).join('\n')}`))
  page.on('response', (r) => {
    if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`)
  })
  page.on('requestfailed', (r) => bad.push(`FAILED ${r.failure()?.errorText} ${r.url()}`))
  return { logs, bad }
}
