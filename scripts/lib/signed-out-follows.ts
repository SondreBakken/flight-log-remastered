// A visitor with no session gets 401 from this route by design (the takeoff list asks it once per
// mount and reads the answer as signed-out), so the verify scripts, which never sign in, tolerate
// exactly that response and Chromium's console error for it. The path is copied from the app:
// if the route moves, its 401 arrives elsewhere and the scripts fail loudly.
const FOLLOWS_PATH = '/api/follows/takeoffs'
const SIGNED_OUT_CONSOLE_PREFIX = 'Failed to load resource: the server responded with a status of 401 ('

function isFollowsUrl(url: string, appOrigin: string): boolean {
  if (!URL.canParse(url)) return false
  const { origin, pathname } = new URL(url)
  return origin === appOrigin && pathname === FOLLOWS_PATH
}

export function isSignedOutFollowsResponse({ status, url }: { status: number; url: string }, appOrigin: string): boolean {
  return status === 401 && isFollowsUrl(url, appOrigin)
}

// The console text names no URL, so the message's own location is what ties it to this request.
export function isSignedOutFollowsConsoleError({ text, locationUrl }: { text: string; locationUrl: string }, appOrigin: string): boolean {
  return text.startsWith(SIGNED_OUT_CONSOLE_PREFIX) && isFollowsUrl(locationUrl, appOrigin)
}
