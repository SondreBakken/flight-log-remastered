'use client'

import { useState, useTransition } from 'react'
import { Trash2 } from 'lucide-react'
import { LocalDateTime } from '@/components/local-date-time'
import type { Comment } from '@/lib/comments/types'
import { catchActionRejection } from '@/lib/server-actions/catch-action-rejection'
import { deleteCommentAction } from './actions'

type CommentItemProps = { comment: Comment; isOwnComment: boolean; tripId: number }

// isOwnComment arrives as a plain prop, resolved once server-side in index.tsx — not from a
// hook called here, which would subscribe to the session once per rendered comment. The
// delete button is the only reason this is a client component at all: it needs an onClick
// handler, wrapped in a transition, to call the Server Action directly (see the Server Actions
// guide's "invoke ... from an event handler ... wrapped in startTransition").
export function CommentItem({ comment, isOwnComment, tripId }: CommentItemProps) {
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function handleDelete() {
    setError(null)
    startTransition(async () => {
      const result = await catchActionRejection(deleteCommentAction(tripId, comment.id))
      if (result.status === 'error') setError(result.message)
    })
  }

  return (
    <li className="rounded-md border border-rule p-3 text-sm">
      <p className="text-xs font-medium opacity-70">{comment.displayName ?? 'Anonymous'}</p>
      <p className="whitespace-pre-line">{comment.body}</p>
      <div className="mt-1 flex items-center justify-between gap-2">
        <p className="text-xs opacity-60"><LocalDateTime options={{ dateStyle: 'medium', timeStyle: 'short' }} value={new Date(comment.createdAt)} /></p>
        {isOwnComment && (
          <button
            className="flex items-center gap-1 text-xs underline underline-offset-2 disabled:opacity-50"
            disabled={isPending}
            onClick={handleDelete}
            type="button"
          >
            <Trash2 aria-hidden="true" size={14} />
            {isPending ? 'Deleting…' : 'Delete'}
          </button>
        )}
      </div>
      {error && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{error}</p>}
    </li>
  )
}
