'use client'

import { useActionState, useRef } from 'react'
import { catchActionRejection } from '@/lib/server-actions/catch-action-rejection'
import { submitWithoutReset } from '@/lib/server-actions/submit-without-reset'
import { submitComment } from './actions'
import type { CommentFormState } from './comment-form-state'

const initialState: CommentFormState = { status: 'idle' }

// Only rendered once comment-composer.tsx has already established the visitor is signed in —
// the Server Action re-checks that itself (see actions.ts's doc comment on why render-time
// gating alone is never a security boundary).
export function CommentForm({ tripId }: { tripId: number }) {
  const submitCommentForFlight = submitComment.bind(null, tripId)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  async function submitWithoutRejection(previous: CommentFormState, formData: FormData): Promise<CommentFormState> {
    const submittedBody = String(formData.get('body') ?? '')
    const next = await catchActionRejection(submitCommentForFlight(previous, formData))
    // Clear only text that was posted: whatever was typed while the post was pending stays.
    if (next.status === 'success' && textareaRef.current?.value === submittedBody) textareaRef.current.value = ''
    return next
  }
  const [state, formAction, pending] = useActionState(submitWithoutRejection, initialState)

  return (
    <form action={formAction} onSubmit={submitWithoutReset(formAction)} className="flex flex-col gap-2">
      <label className="flex flex-col gap-1 text-sm" htmlFor="comment-body">
        Add a comment
        <textarea
          className="rounded border border-frame px-3 py-1.5 text-sm"
          id="comment-body"
          name="body"
          ref={textareaRef}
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
