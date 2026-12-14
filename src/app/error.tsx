'use client'

import { RotateCw } from 'lucide-react'
import type { ErrorInfo } from 'next/error'
import { Callout } from '@/components/callout'

type ErrorPageProps = Pick<ErrorInfo, 'retry'> & {
  error: Error & { digest?: string }
}

export default function ErrorPage({ error, retry }: ErrorPageProps) {
  return (
    <Callout tone="error">
      <h2 className="text-lg font-semibold">Could not load this from flightlog.org</h2>
      <p className="text-sm opacity-80">{error.message}</p>
      <button
        className="flex items-center gap-1.5 rounded border border-frame px-3 py-1.5 text-sm"
        // reset() only re-renders the RSC payload the router already holds, so it would throw the same error again.
        onClick={() => retry()}
        type="button"
      >
        <RotateCw aria-hidden="true" size={14} />
        Try again
      </button>
    </Callout>
  )
}
