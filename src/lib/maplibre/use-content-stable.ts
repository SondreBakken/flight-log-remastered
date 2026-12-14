import { useMemo, useState } from 'react'

// Plain data only: a Date or Map has no own keys and would compare as equal to any other, so
// the constraint makes tsc reject them.
export type PlainData =
  | string
  | number
  | boolean
  | null
  | undefined
  | readonly PlainData[]
  | { readonly [key: string]: PlainData }

function hasSameContent(a: PlainData, b: PlainData): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false

  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    return a.every((item, index) => hasSameContent(item, b[index]))
  }

  const objectA = a as { readonly [key: string]: PlainData }
  const objectB = b as { readonly [key: string]: PlainData }
  const keys = Object.keys(objectA)
  if (keys.length !== Object.keys(objectB).length) return false
  return keys.every((key) => Object.hasOwn(objectB, key) && hasSameContent(objectA[key], objectB[key]))
}

// A server refresh delivers a fresh deserialized copy of unchanged data. A map keyed on the
// prop's reference would be destroyed and rebuilt, losing its zoom and popup. This returns the
// previous reference while the content is equal, so effects keyed on it stay put. The
// comparison is memoized on both references, so a re-render with unchanged references costs
// nothing.
export function useContentStable<T extends PlainData>(value: T): T {
  const [kept, setKept] = useState(value)
  const isUnchanged = useMemo(() => hasSameContent(kept, value), [kept, value])

  if (!isUnchanged) setKept(value)
  return isUnchanged ? kept : value
}
