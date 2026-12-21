// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import {
  createTestDatabase,
  createTestProfile,
  createTestUser,
  createTestVerification,
  createUnmigratedTestDatabase,
  type TestDatabase,
} from '@/lib/db/test-database'
import { getCertificateProgressByPilotId } from './get-certificate-progress-by-pilot-id'
import { ProfilesQueryError } from './profiles-query-error'

let testDatabase: TestDatabase

beforeAll(async () => {
  testDatabase = await createTestDatabase()
})

afterAll(async () => {
  await testDatabase.client.close()
})

describe('getCertificateProgressByPilotId', () => {
  it('reads the progress of the profile linked to the pilot id, for any viewer', async () => {
    const userId = await createTestUser(testDatabase.client)
    await createTestProfile(testDatabase.db, {
      userId,
      flightlogPilotId: 8001,
      certificateLevel: 'PP3',
      certificateLevelSetAt: new Date('2026-08-27T10:00:00Z'),
      certificateChecklist: { PP4: { 'safety-course': true } },
    })

    expect(await getCertificateProgressByPilotId(testDatabase.db, 8001)).toEqual({
      userId,
      level: 'PP3',
      levelSetAt: '2026-08-27T10:00:00.000Z',
      checklist: { PP4: { 'safety-course': true } },
    })
  })

  it('reads an undeclared level as nulls and an empty checklist', async () => {
    const userId = await createTestUser(testDatabase.client)
    await createTestProfile(testDatabase.db, { userId, flightlogPilotId: 8002 })

    expect(await getCertificateProgressByPilotId(testDatabase.db, 8002)).toEqual({
      userId,
      level: null,
      levelSetAt: null,
      checklist: {},
    })
  })

  it('returns null when no profile has linked the pilot id', async () => {
    expect(await getCertificateProgressByPilotId(testDatabase.db, 8003)).toBeNull()
  })

  describe('when several profiles link the same pilot id', () => {
    // Returns [lower, higher] user ids, inserting the higher profile first so insert order cannot pass for the lowest id.
    async function createLinkedProfiles(pilotId: number): Promise<[string, string]> {
      const [lower, higher] = [await createTestUser(testDatabase.client), await createTestUser(testDatabase.client)].sort()
      for (const userId of [higher, lower]) {
        await createTestProfile(testDatabase.db, { userId, flightlogPilotId: pilotId })
      }
      return [lower, higher]
    }

    async function readUserId(pilotId: number): Promise<string | undefined> {
      return (await getCertificateProgressByPilotId(testDatabase.db, pilotId))?.userId
    }

    it('prefers the profile verified for the pilot id over a lower user id', async () => {
      const [lower, higher] = await createLinkedProfiles(8010)
      await createTestVerification(testDatabase.db, { email: 'pilot@example.com', userId: higher, status: 'verified', flightlogPilotId: 8010 })

      expect(lower < higher).toBe(true)
      expect(await readUserId(8010)).toBe(higher)
    })

    it('ignores a pending verification', async () => {
      const [lower, higher] = await createLinkedProfiles(8011)
      await createTestVerification(testDatabase.db, { email: 'pilot@example.com', userId: higher, status: 'pending', flightlogPilotId: 8011 })

      expect(await readUserId(8011)).toBe(lower)
    })

    it('ignores a verification bound to another pilot id', async () => {
      const [lower, higher] = await createLinkedProfiles(8012)
      await createTestVerification(testDatabase.db, { email: 'pilot@example.com', userId: higher, status: 'verified', flightlogPilotId: 8099 })

      expect(await readUserId(8012)).toBe(lower)
    })

    it.each([
      { pilotId: 8013, order: 'higher first' },
      { pilotId: 8014, order: 'lower first' },
    ])('picks the lowest user id when none is verified, inserted $order', async ({ pilotId, order }) => {
      const [lower, higher] = [await createTestUser(testDatabase.client), await createTestUser(testDatabase.client)].sort()
      for (const userId of order === 'higher first' ? [higher, lower] : [lower, higher]) {
        await createTestProfile(testDatabase.db, { userId, flightlogPilotId: pilotId })
      }

      expect(await readUserId(pilotId)).toBe(lower)
    })

    it('picks the lowest user id when several are verified', async () => {
      const [a, b] = [await createTestUser(testDatabase.client), await createTestUser(testDatabase.client)]
      const [lower, higher] = [a, b].sort()
      for (const userId of [higher, lower]) {
        await createTestProfile(testDatabase.db, { userId, flightlogPilotId: 8015 })
        await createTestVerification(testDatabase.db, { email: 'pilot@example.com', userId, status: 'verified', flightlogPilotId: 8015 })
      }

      expect(await readUserId(8015)).toBe(lower)
    })
  })

  it('throws a ProfilesQueryError when the query fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const unmigrated = createUnmigratedTestDatabase()

    await expect(getCertificateProgressByPilotId(unmigrated.db, 8004)).rejects.toBeInstanceOf(ProfilesQueryError)
    await unmigrated.client.close()
  })
})
