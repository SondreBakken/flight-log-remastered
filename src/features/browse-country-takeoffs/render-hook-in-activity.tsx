import { Activity, createElement, type ReactNode } from 'react'
import { renderHook } from '@testing-library/react'

// Renders a hook under an Activity whose mode the test flips, to drive the hide-then-reveal path.
export function renderHookInActivity<Result>(hook: () => Result) {
  let mode: 'visible' | 'hidden' = 'visible'
  // ActivityProps requires children in props, which createElement's overloads only accept there.
  // eslint-disable-next-line react/no-children-prop
  const wrapper = ({ children }: { children: ReactNode }) => createElement(Activity, { mode, children })
  const rendered = renderHook(hook, { wrapper })
  return {
    ...rendered,
    setMode(next: 'visible' | 'hidden') {
      mode = next
      rendered.rerender()
    },
  }
}
