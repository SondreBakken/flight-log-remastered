import { eq } from 'drizzle-orm'
import type { Database } from '@/lib/db/client'
import { profiles } from '@/lib/db/schema'
import {
  certificateProgressColumns,
  toCertificateProgressRow,
  type CertificateProgressRow,
} from './get-certificate-progress-by-pilot-id'
import { ProfilesQueryError } from './profiles-query-error'

// The row the certificate edit actions write: profiles are keyed by user id, so unlike the pilot id
// lookup this is unambiguous.
export async function getCertificateProgressByUserId(db: Database, userId: string): Promise<CertificateProgressRow | null> {
  const [row] = await db
    .select(certificateProgressColumns)
    .from(profiles)
    .where(eq(profiles.userId, userId))
    .limit(1)
    .catch((error: unknown) => {
      console.error('[profiles] failed to load certificate progress for user id:', error)
      throw new ProfilesQueryError(`Failed to load certificate progress for user id ${userId}`, { cause: error })
    })
  return row === undefined ? null : toCertificateProgressRow(row)
}
