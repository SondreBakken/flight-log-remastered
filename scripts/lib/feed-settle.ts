// Page-side settle predicates of scripts/verify-feed.mts. Playwright serializes only a function's
// source into the page, so each body must not touch module scope (hence the literals inline, with
// no constants or helpers), as in scripts/lib/feed-rows.ts.
// The scope is `main` because src/app/page.tsx streams the feed inside <Suspense>: React first
// writes the content into a hidden container outside `main` and moves it into `main` later, so
// text found anywhere in the document can pass while `main` is still empty.

// A DEFINITIVE settle condition: rows rendered, or the feed explicitly reports it has
// none. Deliberately NOT "loading text is absent" — that is trivially true before
// hydration even starts (no "loading…" text exists yet either), which is exactly the
// `[].every(...)`-shaped vacuous-pass bug this script was rejected for elsewhere.
export function isFeedSettled(): boolean {
  const hasRows = document.querySelectorAll('main table tbody tr').length > 0
  const hasEmptyText = document.querySelector('main')?.textContent?.includes('No recent flights from the pilots you follow') ?? false
  return hasRows || hasEmptyText
}

// SignedOutHome is a server component that fetches live flightlog.org data: it settles on its
// table rows or its "unavailable" fallback.
export function isSignedOutHomeSettled(): boolean {
  const hasRows = document.querySelectorAll('main table tbody tr').length > 0
  const hasFallback = document.querySelector('main')?.textContent?.includes('Recent flights are unavailable right now.') ?? false
  return hasRows || hasFallback
}

export function isNotFollowingPromptShown(): boolean {
  return document.querySelector('main')?.textContent?.includes('You are not following any pilots yet') ?? false
}
