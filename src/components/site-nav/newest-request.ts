// Only the newest request may write: a slower, older answer would resurrect a stale value.
export type NewestRequest = {
  begin: () => number
  isLatest: (request: number) => boolean
}

export function createNewestRequest(): NewestRequest {
  let latestRequest = 0
  return {
    begin: () => ++latestRequest,
    isLatest: (request) => request === latestRequest,
  }
}
