import type { ReactNode } from 'react'
import { classes } from '@/lib/classes'

export function MapPlaceholder({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={classes(
        className,
        'flex items-center justify-center rounded-md border border-dashed border-rule text-sm opacity-60',
      )}
    >
      {children}
    </div>
  )
}

export function MapUnavailable({ className }: { className?: string }) {
  return <MapPlaceholder className={className}>The map cannot be displayed.</MapPlaceholder>
}
