'use client'

import { useActionState } from 'react'
import { catchActionRejection } from '@/lib/server-actions/catch-action-rejection'
import { submitComment } from './actions'
import type { CommentFormState } from './comment-form-state'

const initialState: CommentFormState = { status: 'idle' }

// Only rendered once comment-composer.tsx has already established the visitor is signed in —
// the Server Action re-checks that itself (see actions.ts's doc comment on why render-time
// gating alone is never a security boundary).
export function CommentForm({ tripId }: { tripId: number }) {
  const submitCommentForFlight = submitComment.bind(null, tripId)
  async function submitWithoutRejection(previous: CommentFormState, formData: FormData): Promise<CommentFormState> {
    const next = await catchActionRejection(submitCommentForFlight(previous, formData))
    // A rejection carries no body; a server-sent body wins over the submitted one.
    return next.status === 'error' ? { body: String(formData.get('body') ?? ''), ...next } : next
  }
  const [state, formAction, pending] = useActionState(submitWithoutRejection, initialState)

  // React resets the form after every action, success or error. The textarea is restored to its
  // defaultValue: the echoed body on error (typed text survives), empty otherwise (cleared).
  return (
    <form action={formAction} className="flex flex-col gap-2">
      <label className="flex flex-col gap-1 text-sm" htmlFor="comment-body">
        Add a comment
        <textarea
          className="rounded border border-frame px-3 py-1.5 text-sm"
          id="comment-body"
          name="body"
          defaultValue={state.status === 'error' ? state.body : ''}
          required
          rows={3}
        />
      </label>
      <button
        className="self-start rounded border border-frame px-3 py-1.5 text-sm disabled:opacity-50"
        disabled={pending}
        type="submit"
      >
        {pending ? 'Posting…' : 'Post comment'}
      </button>
      <p aria-live="polite" className="text-sm text-red-600 dark:text-red-400">
        {state.status === 'error' && state.message}
      </p>
    </form>
  )
}
