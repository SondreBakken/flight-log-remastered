'use client'

import { Component, type ReactNode } from 'react'

type Props = { fallback: string; children: ReactNode }
type State = { hasError: boolean; children: ReactNode }

// A real error boundary, not just a Suspense boundary — Suspense only covers the loading state,
// it does not catch a thrown error. Both of this page's sections (Followers, CommentsOnMyFlights
// in index.tsx) can throw for their own reason — see index.tsx's own doc comment — and without
// this, either throw would propagate past its own Suspense boundary and up to the nearest error
// boundary in the tree, which is the app-root src/app/error.tsx (there's no error.tsx or client
// error boundary under src/app/account/), taking down the whole page including the other,
// unrelated section. One generic component wrapping each section with its own fallback string,
// rather than two byte-identical classes differing only in that string.
//
// With cacheComponents a page the user leaves stays mounted in a hidden Activity, so this boundary
// outlives the visit and would keep its error forever. A new `children` element is the only sign
// that a fresh RSC payload arrived, so that resets it; the same "reset on changed prop" idea as
// use-followed-state.ts. Resetting on hide would not hold: the hidden subtree re-renders the same
// errored children, throws again and sets the error back.
export class SectionErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, children: this.props.children }

  static getDerivedStateFromProps(props: Props, state: State): State | null {
    return props.children !== state.children ? { hasError: false, children: props.children } : null
  }

  static getDerivedStateFromError(): Pick<State, 'hasError'> {
    return { hasError: true }
  }

  render() {
    if (this.state.hasError) {
      return <p className="text-sm opacity-70">{this.props.fallback}</p>
    }
    return this.props.children
  }
}
