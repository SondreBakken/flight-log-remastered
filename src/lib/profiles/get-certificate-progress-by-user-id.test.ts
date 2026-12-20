// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import {
  createTestDatabase,
  createTestProfile,
  createTestUser,
  createUnmigratedTestDatabase,
  type TestDatabase,
} from '@/lib/db/test-database'
import { getCertificateProgressByUserId } from './get-certificate-progress-by-user-id'
import { ProfilesQueryError } from './profiles-query-error'

let testDatabase: TestDatabase

beforeAll(async () => {
  testDatabase = await createTestDatabase()
})

afterAll(async () => {
  await testDatabase.client.close()
})

describe('getCertificateProgressByUserId', () => {
  it("reads the user's own row when another profile claimed the same pilot id first", async () => {
    const userA = await createTestUser(testDatabase.client)
    await createTestProfile(testDatabase.db, {
      userId: userA,
      flightlogPilotId: 8101,
      certificateLevel: 'PP5',
      certificateLevelSetAt: new Date('2026-08-27T10:00:00Z'),
      certificateChecklist: { PP5: { 'xc-flights': true } },
    })
    const userB = await createTestUser(testDatabase.client)
    await createTestProfile(testDatabase.db, { userId: userB, flightlogPilotId: 8101 })

    expect(await getCertificateProgressByUserId(testDatabase.db, userB)).toEqual({
      userId: userB,
      level: null,
      levelSetAt: null,
      checklist: {},
    })
  })

  it('maps a declared level, set-at date and checklist', async () => {
    const userId = await createTestUser(testDatabase.client)
    await createTestProfile(testDatabase.db, {
      userId,
      flightlogPilotId: 8102,
      certificateLevel: 'PP3',
      certificateLevelSetAt: new Date('2026-08-27T10:00:00Z'),
      certificateChecklist: { PP4: { 'safety-course': true } },
    })

    expect(await getCertificateProgressByUserId(testDatabase.db, userId)).toEqual({
      userId,
      level: 'PP3',
      levelSetAt: '2026-08-27T10:00:00.000Z',
      checklist: { PP4: { 'safety-course': true } },
    })
  })

  it('returns null for a user with no profile row', async () => {
    const userId = await createTestUser(testDatabase.client)

    expect(await getCertificateProgressByUserId(testDatabase.db, userId)).toBeNull()
  })

  it('throws a ProfilesQueryError when the query fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const unmigrated = createUnmigratedTestDatabase()

    await expect(getCertificateProgressByUserId(unmigrated.db, 'user-x')).rejects.toBeInstanceOf(ProfilesQueryError)
    await unmigrated.client.close()
  })
})
