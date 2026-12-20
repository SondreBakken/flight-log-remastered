import { afterEach, describe, expect, it } from 'vitest'
import { renderToString } from 'react-dom/server'
import { render } from '@testing-library/react'
import { LocalDateTime } from './index'

const value = new Date('2026-08-13T10:32:00.000Z')
const options = { hour: '2-digit', minute: '2-digit' } as const
const originalTimeZone = process.env.TZ

afterEach(() => {
  if (originalTimeZone === undefined) delete process.env.TZ
  else process.env.TZ = originalTimeZone
})

describe('LocalDateTime', () => {
  it('server-renders the time in UTC with a UTC label, whatever the process time zone', () => {
    process.env.TZ = 'Europe/Oslo'

    expect(renderToString(<LocalDateTime options={options} value={value} />)).toContain('10:32 UTC')
  })

  it('shows the viewer-local time without a UTC label on a client-only render', () => {
    process.env.TZ = 'Europe/Oslo'

    const { container } = render(<LocalDateTime options={options} value={value} />)

    expect(container.textContent).toMatch(/12:32/)
    expect(container.textContent).not.toContain('UTC')
  })

  it('exposes the instant machine-readably on the time element', () => {
    const { container } = render(<LocalDateTime options={options} value={value} />)

    expect(container.querySelector('time')?.getAttribute('datetime')).toBe('2026-08-13T10:32:00.000Z')
  })
})
