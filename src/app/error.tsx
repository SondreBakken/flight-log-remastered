'use client'

import { RotateCw } from 'lucide-react'
import type { ErrorInfo } from 'next/error'
import { Callout } from '@/components/callout'
import { ERROR_PAGE_HEADING } from './error-heading'

const VISITOR_TEXT = 'This page could not be loaded. flightlog.org may be slow or not answering. Try again in a moment.'

type ErrorPageProps = Pick<ErrorInfo, 'retry'> & {
  error: Error & { digest?: string }
}

export default function ErrorPage({ error, retry }: ErrorPageProps) {
  return (
    <Callout tone="error">
      <h2 className="text-lg font-semibold">{ERROR_PAGE_HEADING}</h2>
      {/* In production error.message is a placeholder for server errors, so only development shows it. */}
      <p className="text-sm opacity-80">{process.env.NODE_ENV === 'development' ? error.message : VISITOR_TEXT}</p>
      {error.digest ? <p className="text-sm opacity-80">Error code: {error.digest}</p> : null}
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
