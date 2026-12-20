import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { TrackPoint } from '@/lib/flightlog/types'
import { Barogram } from './barogram'

const NO_HOVER = () => {}

function point(secondsFromStart: number, altitude: number): TrackPoint {
  return { lat: 46, lon: 8, altitude, secondsFromStart }
}

describe('Barogram frame', () => {
  it('draws the real chart inside the MapFrame', () => {
    const points = [point(0, 1000), point(60, 1200), point(120, 1500)]
    const { container } = render(<Barogram points={points} hoveredIndex={null} onHoverIndex={NO_HOVER} />)

    const frame = container.querySelector('.border-frame')
    expect(frame).toBeTruthy()
    expect(frame?.querySelector('svg[role="slider"]')).toBeTruthy()
  })

  it('leaves the empty state unframed', () => {
    const { container } = render(<Barogram points={[]} hoveredIndex={null} onHoverIndex={NO_HOVER} />)

    expect(container.querySelector('.border-frame')).toBeNull()
    expect(container.textContent).toContain('No track points')
  })
})

const HUNDRED_POINTS = Array.from({ length: 100 }, (_, i) => point(i * 60, 1000 + i))

function pressKeys(hoveredIndex: number, keys: string[], points = HUNDRED_POINTS): number[][] {
  const spy = vi.fn()
  const { unmount } = render(<Barogram points={points} hoveredIndex={hoveredIndex} onHoverIndex={spy} />)
  const slider = screen.getByRole('slider')
  for (const key of keys) fireEvent.keyDown(slider, { key })
  unmount()
  return spy.mock.calls
}

describe('Barogram keyboard (WAI-ARIA slider)', () => {
  it('increases with ArrowUp and PageUp', () => {
    const spy = vi.fn()
    render(<Barogram points={HUNDRED_POINTS} hoveredIndex={5} onHoverIndex={spy} />)
    const slider = screen.getByRole('slider')
    fireEvent.keyDown(slider, { key: 'ArrowUp' })
    fireEvent.keyDown(slider, { key: 'PageUp' })

    expect(spy.mock.calls).toEqual([[6], [25]])
  })

  it('decreases with ArrowDown, ArrowLeft and PageDown, and ArrowRight increases', () => {
    const spy = vi.fn()
    render(<Barogram points={HUNDRED_POINTS} hoveredIndex={50} onHoverIndex={spy} />)
    const slider = screen.getByRole('slider')
    for (const key of ['ArrowDown', 'ArrowLeft', 'PageDown', 'ArrowRight']) fireEvent.keyDown(slider, { key })

    expect(spy.mock.calls).toEqual([[49], [49], [30], [51]])
  })

  it('clamps the coarse step at both ends', () => {
    expect(pressKeys(95, ['PageUp'])).toEqual([[99]])
    expect(pressKeys(5, ['PageDown'])).toEqual([[0]])
  })
})

describe('Barogram points that share seconds', () => {
  const pair = [point(0, 1000), point(1, 1100), point(1, 1200), point(2, 1300)]

  it('draws the hovered point itself and steps on from it', () => {
    const spy = vi.fn()
    render(<Barogram points={pair} hoveredIndex={2} onHoverIndex={spy} />)
    const indicator = screen.getByTestId('barogram-hover-indicator')

    expect(indicator.getAttribute('data-index')).toBe('2')
    expect(indicator.getAttribute('data-altitude')).toBe('1200')

    fireEvent.keyDown(screen.getByRole('slider'), { key: 'ArrowRight' })
    expect(spy).toHaveBeenLastCalledWith(3)
  })

  it('walks through the pair when hover state is held by the parent', () => {
    const seen: number[] = []
    function Wrapper() {
      const [hoveredIndex, setHoveredIndex] = useState<number | null>(0)
      return (
        <Barogram
          points={pair}
          hoveredIndex={hoveredIndex}
          onHoverIndex={(index) => {
            if (index !== null) seen.push(index)
            setHoveredIndex(index)
          }}
        />
      )
    }
    render(<Wrapper />)
    const slider = screen.getByRole('slider')
    for (let press = 0; press < 3; press++) fireEvent.keyDown(slider, { key: 'ArrowRight' })

    expect(seen).toEqual([1, 2, 3])
    expect(screen.getByTestId('barogram-hover-indicator').getAttribute('data-index')).toBe('3')
  })
})

describe('Barogram hovered point dropped by downsampling', () => {
  it('draws the nearest surviving point in time', () => {
    const longTrack = Array.from({ length: 2000 }, (_, i) => point(i * 10, 1000 + (i % 7)))
    const dropped = longTrack.findIndex((_, i) => {
      const { unmount } = render(<Barogram points={longTrack} hoveredIndex={i} onHoverIndex={NO_HOVER} />)
      const drawn = screen.getByTestId('barogram-hover-indicator').getAttribute('data-index')
      unmount()
      return drawn !== String(i)
    })
    expect(dropped).toBeGreaterThan(-1)

    render(<Barogram points={longTrack} hoveredIndex={dropped} onHoverIndex={NO_HOVER} />)
    const drawnSeconds = Number(screen.getByTestId('barogram-hover-indicator').getAttribute('data-seconds'))
    expect(Math.abs(drawnSeconds - longTrack[dropped].secondsFromStart)).toBeLessThanOrEqual(100)
  })
})
