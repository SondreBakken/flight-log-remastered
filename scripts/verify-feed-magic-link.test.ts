// @vitest-environment node
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { verification } from '@/lib/db/auth-schema'
import { createTestDatabase, type TestDatabase } from '@/lib/db/test-database'

// verify-feed.mts connects to Postgres on import, so the minting SQL is read as text and run
// against PGlite under different session time zones.
const FIVE_MINUTES_MS = 5 * 60 * 1000
const UPPER_SLACK_MS = 60 * 1000

function readMintSql(): string {
  const source = readFileSync(join(import.meta.dirname, 'verify-feed.mts'), 'utf8')
  const sql = source.match(/`(insert into verification[^`]*)`/)?.[1]
  if (!sql) throw new Error('insert into verification statement not found in verify-feed.mts')
  return sql
}

let database: TestDatabase

afterEach(async () => {
  await database.client.close()
})

describe('verify-feed.mts magic-link token expiry', () => {
  it.each(['America/New_York', 'Asia/Tokyo', 'UTC'])(
    'expires within five minutes from now when the session time zone is %s',
    async (zone) => {
      database = await createTestDatabase()
      await database.client.exec(`set time zone '${zone}'`)
      if (zone !== 'UTC') {
        const { rows } = await database.client.query<{ offset: string }>(
          `select extract(epoch from (now()::timestamp - (now() at time zone 'utc')))::text as offset`,
        )
        expect(Number(rows[0].offset)).not.toBe(0)
      }

      const before = Date.now()
      await database.client.query(readMintSql(), [
        randomUUID(),
        'magic-link:t',
        JSON.stringify({ type: 'magic-link', email: 'a@example.test' }),
      ])
      const [row] = await database.db.select().from(verification)

      const expiresAt = row.expiresAt.getTime()
      expect(expiresAt).toBeGreaterThan(before)
      expect(expiresAt).toBeLessThanOrEqual(Date.now() + FIVE_MINUTES_MS + UPPER_SLACK_MS)
    },
  )
})
