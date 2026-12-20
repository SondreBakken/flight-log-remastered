import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Comment } from '@/lib/comments/types'
import { renderThenHydrate } from '@/lib/testing/hydrate'
import { CommentItem } from './comment-item'

vi.mock('./actions', () => ({
  deleteCommentAction: vi.fn(),
}))

const comment: Comment = {
  id: 'comment-1',
  userId: 'user-a',
  body: 'nice flight',
  createdAt: '2026-01-01T00:00:00.000Z',
  displayName: 'Alex',
}
const originalTimeZone = process.env.TZ

afterEach(() => {
  if (originalTimeZone === undefined) delete process.env.TZ
  else process.env.TZ = originalTimeZone
})

describe('CommentItem hydration, comment date', () => {
  it('renders the date in UTC on the server and in the viewer zone after hydration, with no recoverable error', () => {
    process.env.TZ = 'UTC'
    const onRecoverableError = vi.fn()

    const { container, serverMarkup, unmount } = renderThenHydrate(
      <CommentItem comment={comment} isOwnComment={false} tripId={1} />,
      {
        beforeHydrate: () => {
          process.env.TZ = 'America/New_York'
        },
        onRecoverableError,
      },
    )

    expect(onRecoverableError).not.toHaveBeenCalled()
    expect(serverMarkup).toContain('1 Jan 2026, 00:00 UTC')
    expect(container.textContent).toContain('2025')
    expect(container.textContent).not.toContain('UTC')
    unmount()
  })
})
