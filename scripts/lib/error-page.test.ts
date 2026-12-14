import { createElement } from 'react'
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import ErrorPage from '../../src/app/error'
import { ERROR_PAGE_HEADING } from '../../src/app/error-heading'
import { hasErrorPageHeading } from './error-page'

function pageOf(html: string): HTMLElement {
  const root = document.createElement('div')
  root.innerHTML = html
  return root
}

// Playwright rebuilds the function from its source in the page, so the serialized copy must answer the same.
const rebuilt = new Function(`return (${hasErrorPageHeading.toString()})`)() as typeof hasErrorPageHeading

describe.each([
  ['imported', hasErrorPageHeading],
  ['rebuilt from its source', rebuilt],
])('hasErrorPageHeading (%s)', (_label, detect) => {
  it('is true for a rendered ErrorPage', () => {
    const { container } = render(createElement(ErrorPage, { error: new Error('x'), retry: () => {} }))
    expect(detect(container, ERROR_PAGE_HEADING)).toBe(true)
  })

  it('is false for an empty page', () => {
    expect(detect(pageOf(''), ERROR_PAGE_HEADING)).toBe(false)
  })

  it('is false for an inline action error that only starts with the heading', () => {
    expect(detect(pageOf('<p>Something went wrong. Try again.</p>'), ERROR_PAGE_HEADING)).toBe(false)
  })

  it('is false for a non-heading element whose whole text is the heading', () => {
    expect(detect(pageOf('<p>Something went wrong</p>'), ERROR_PAGE_HEADING)).toBe(false)
  })

  it('is false for an h2 that only starts with the heading', () => {
    expect(detect(pageOf('<h2>Something went wrong here</h2>'), ERROR_PAGE_HEADING)).toBe(false)
  })
})
