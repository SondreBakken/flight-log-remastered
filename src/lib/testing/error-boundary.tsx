import { Component, type ReactElement, type ReactNode } from 'react'
import { render } from '@testing-library/react'

// Stands in for src/app/error.tsx: a rejection that escapes a component's own handling lands
// here and replaces the tree with the text "boundary", as it would replace the page.
class TestErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  render() {
    return this.state.hasError ? 'boundary' : this.props.children
  }
}

export function renderInErrorBoundary(ui: ReactElement) {
  return render(<TestErrorBoundary>{ui}</TestErrorBoundary>)
}
