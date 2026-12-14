import type { Page } from 'playwright'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { waitForMapSettled } from './verify-settle'

const HANDLE = '__flownSitesMap'
const SOURCE_ID = 'flown-sites'
const window_ = window as unknown as Record<string, unknown>

type Condition = (arg: { handle: string; sourceId: string }) => unknown
type Fake = { style?: object; getSource: (id: string) => unknown; isSourceLoaded: (id: string) => boolean }

// Playwright rebuilds the function from its source in the page, so only the source and its argument cross over.
const rebuild = (fn: unknown) => new Function(`return (${String(fn)})`)() as Condition

// MapLibre's getSource reads this.style.sourceCaches and throws a TypeError before a style exists.
function fakeMap(sources: Record<string, boolean>, hasStyle = true): Fake {
  const map: Fake = {
    getSource: (id) => {
      if (!map.style) throw new TypeError("Cannot read properties of undefined (reading 'getSource')")
      return id in sources ? {} : undefined
    },
    isSourceLoaded: vi.fn((id: string) => sources[id] === true),
  }
  if (hasStyle) map.style = {}
  return map
}

function captureCondition(): { run: () => unknown } {
  let captured: { fn: unknown; arg: { handle: string; sourceId: string } } | undefined
  const page = {
    waitForFunction: async (fn: unknown, arg: { handle: string; sourceId: string }) => {
      captured = { fn, arg }
      return undefined
    },
  } as unknown as Page
  void waitForMapSettled(page, { handle: HANDLE, sourceId: SOURCE_ID })
  return { run: () => rebuild(captured!.fn)(captured!.arg) }
}

afterEach(() => {
  delete window_[HANDLE]
})

describe('waitForMapSettled condition, run from its own source', () => {
  it('is falsy and does not throw with no handle on window', () => {
    const { run } = captureCondition()
    expect(run()).toBeFalsy()
  })

  it('is falsy without calling getSource or isSourceLoaded when the map has no style', () => {
    const map = fakeMap({ [SOURCE_ID]: true }, false)
    const getSource = vi.spyOn(map, 'getSource')
    window_[HANDLE] = map
    const { run } = captureCondition()
    expect(run()).toBeFalsy()
    expect(getSource).not.toHaveBeenCalled()
    expect(map.isSourceLoaded).not.toHaveBeenCalled()
  })

  it('is falsy and never asks isSourceLoaded when the style holds only another source', () => {
    const map = fakeMap({ osm: true })
    window_[HANDLE] = map
    const { run } = captureCondition()
    expect(run()).toBeFalsy()
    expect(map.isSourceLoaded).not.toHaveBeenCalled()
  })

  it('is falsy while the source is present but not loaded', () => {
    window_[HANDLE] = fakeMap({ [SOURCE_ID]: false })
    const { run } = captureCondition()
    expect(run()).toBeFalsy()
  })

  it('is true once the source is loaded', () => {
    window_[HANDLE] = fakeMap({ [SOURCE_ID]: true })
    const { run } = captureCondition()
    expect(run()).toBe(true)
  })
})

describe('waitForMapSettled across successive polls', () => {
  it('resolves true on the fifth poll and asks isSourceLoaded only for the last two', async () => {
    const sources: Record<string, boolean> = {}
    const map = fakeMap(sources, false)
    const states: (() => void)[] = [
      () => delete window_[HANDLE],
      () => {
        window_[HANDLE] = map
      },
      () => {
        map.style = {}
      },
      () => {
        sources[SOURCE_ID] = false
      },
      () => {
        sources[SOURCE_ID] = true
      },
    ]
    let polls = 0
    // Like Playwright: poll until the condition is truthy, reject when it throws.
    const page = {
      waitForFunction: async (fn: unknown, arg: { handle: string; sourceId: string }) => {
        const condition = rebuild(fn)
        for (const enter of states) {
          enter()
          polls += 1
          if (condition(arg)) return
        }
        throw new Error('stand-in timeout')
      },
    } as unknown as Page

    const settled = await waitForMapSettled(page, { handle: HANDLE, sourceId: SOURCE_ID })

    expect(settled).toBe(true)
    expect(polls).toBe(5)
    expect(map.isSourceLoaded).toHaveBeenCalledTimes(2)
  })
})
