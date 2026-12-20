'use client'

import { useSyncExternalStore } from 'react'

const subscribeToNothing = () => () => {}

// The server snapshot is what the server renders and what hydration renders first, so it must not
// read the ambient locale or time zone (they differ between server and browser and would fail
// hydration). The client snapshot takes over right after hydration with the viewer's own.
// ` UTC` is appended by hand: `timeZoneName` throws alongside `dateStyle`/`timeStyle`.
export function LocalDateTime({ value, options }: { value: Date; options: Intl.DateTimeFormatOptions }) {
  const text = useSyncExternalStore(
    subscribeToNothing,
    () => new Intl.DateTimeFormat(undefined, options).format(value),
    () => `${new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(value)} UTC`,
  )

  return <time dateTime={value.toISOString()}>{text}</time>
}
