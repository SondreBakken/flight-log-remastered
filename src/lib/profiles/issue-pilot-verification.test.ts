// @vitest-environment node
import { pageinspect } from '@electric-sql/pglite/contrib/pageinspect'
import { sql } from 'drizzle-orm'
import { createHash } from 'node:crypto'
import { inspect } from 'node:util'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

// generate-otp-code.ts guards node:crypto with 'server-only', which throws outside a react-server bundle.
vi.mock('server-only', () => ({}))

vi.mock('./generate-otp-code', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./generate-otp-code')>()
  return { ...actual, generateOtpCode: vi.fn(actual.generateOtpCode) }
})

import {
  createTestDatabase,
  createTestProfile,
  createTestUser,
  createUnmigratedTestDatabase,
  findTestVerification,
  type TestDatabase,
} from '@/lib/db/test-database'
import { generateOtpCode } from './generate-otp-code'
import { issuePilotVerification } from './issue-pilot-verification'
import { ProfilesQueryError } from './profiles-query-error'

let testDatabase: TestDatabase

beforeAll(async () => {
  testDatabase = await createTestDatabase({ pageinspect })
  await testDatabase.client.exec('create extension pageinspect')
})

afterAll(async () => {
  await testDatabase.client.close()
})

async function createLinkedUser(pilotId: number): Promise<string> {
  const userId = await createTestUser(testDatabase.client)
  await createTestProfile(testDatabase.db, { userId, flightlogPilotId: pilotId })
  return userId
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

type ProfileRowLock = { isOurs: boolean; isLockOnly: boolean; isExclusiveOrShare: boolean }

// Reads the lock the current transaction holds on a profile row from its heap tuple header.
// HEAP_XMAX_EXCL_LOCK is set by `for share` and stronger locks, not by `for key share`, which is
// what a relink (it updates no key column) would not wait for.
async function readProfileRowLock(tx: TestDatabase['db'], userId: string): Promise<ProfileRowLock> {
  const result = await tx.execute<ProfileRowLock>(sql`
    select
      item.t_xmax = pg_current_xact_id()::xid as "isOurs",
      'HEAP_XMAX_LOCK_ONLY' = any(flags.raw_flags) as "isLockOnly",
      'HEAP_XMAX_EXCL_LOCK' = any(flags.raw_flags) as "isExclusiveOrShare"
    from profiles
    join lateral heap_page_items(get_raw_page('profiles', (profiles.ctid::text::point)[0]::int)) item
      on item.lp = (profiles.ctid::text::point)[1]::int
    cross join lateral heap_tuple_infomask_flags(item.t_infomask, item.t_infomask2) flags
    where profiles.user_id = ${userId}`)
  return result.rows[0]
}

describe('issuePilotVerification', () => {
  it('holds a share lock on the profile row until the transaction ends, so a concurrent relink waits', async () => {
    const userId = await createLinkedUser(1001)

    const lock = await testDatabase.db.transaction(async (tx) => {
      const result = await issuePilotVerification(tx, userId, 'pilot@example.test')
      expect(result).toMatchObject({ kind: 'issued', boundPilotId: 1001 })
      return readProfileRowLock(tx, userId)
    })

    expect(lock).toEqual({ isOurs: true, isLockOnly: true, isExclusiveOrShare: true })
  })

  it("issues a six-digit code bound to the user's linked pilot id and stores it pending", async () => {
    const userId = await createLinkedUser(900024)

    const result = await issuePilotVerification(testDatabase.db, userId, 'pilot@example.test')

    expect(result).toEqual({ kind: 'issued', code: expect.stringMatching(/^\d{6}$/), boundPilotId: 900024 })
    expect(await findTestVerification(testDatabase.db, userId)).toMatchObject({
      status: 'pending',
      flightlogPilotId: 900024,
      email: 'pilot@example.test',
    })
  })

  it('stores only the hash of the code and returns no hash to the caller', async () => {
    const userId = await createLinkedUser(4550)

    const result = await issuePilotVerification(testDatabase.db, userId, 'pilot@example.test')
    if (result.kind !== 'issued') throw new Error(`expected an issued code, got ${result.kind}`)

    const storedHash = (await findTestVerification(testDatabase.db, userId))?.otpCodeHash
    expect(storedHash).toBe(sha256Hex(result.code))
    expect(Object.keys(result).sort()).toEqual(['boundPilotId', 'code', 'kind'])
    expect(JSON.stringify(result)).not.toContain(storedHash)
  })

  it("writes only the given user's verification, leaving another user's untouched", async () => {
    const userId = await createLinkedUser(4551)
    const otherUserId = await createLinkedUser(4552)
    await issuePilotVerification(testDatabase.db, otherUserId, 'other@example.test')
    const otherBefore = await findTestVerification(testDatabase.db, otherUserId)

    await issuePilotVerification(testDatabase.db, userId, 'pilot@example.test')

    expect(await findTestVerification(testDatabase.db, otherUserId)).toEqual(otherBefore)
  })

  it('maps P0001 to no-linked-pilot-id when the user has no pilot id linked', async () => {
    const userId = await createTestUser(testDatabase.client)

    expect(await issuePilotVerification(testDatabase.db, userId, 'pilot@example.test')).toEqual({ kind: 'no-linked-pilot-id' })
  })

  it('maps RL001 to rate-limited when a code was issued within the last minute', async () => {
    const userId = await createLinkedUser(4553)
    await issuePilotVerification(testDatabase.db, userId, 'pilot@example.test')

    expect(await issuePilotVerification(testDatabase.db, userId, 'pilot@example.test')).toEqual({ kind: 'rate-limited' })
  })

  it('throws a ProfilesQueryError for any other database failure', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    logged.mockClear()
    vi.mocked(generateOtpCode).mockReturnValueOnce('654321')
    const unmigrated = createUnmigratedTestDatabase()

    const rejected = await issuePilotVerification(unmigrated.db, 'user-abc', 'private-pilot@example.test').catch((error) => error)

    expect(rejected).toBeInstanceOf(ProfilesQueryError)
    for (const secret of ['654321', 'private-pilot@example.test']) {
      expect(inspect(logged.mock.calls, { depth: null })).not.toContain(secret)
      expect(inspect(rejected, { depth: null })).not.toContain(secret)
    }
    await unmigrated.client.close()
  })
})
