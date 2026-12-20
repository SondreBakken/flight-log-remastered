import { inspect } from 'node:util'
import { describe, expect, it } from 'vitest'
import { postgresErrorCode } from './postgres-error-code'
import { redactQueryError } from './redact-query-error'

describe('redactQueryError', () => {
  it('keeps the driver message and SQLSTATE of a wrapped error and drops the wrapper', () => {
    const wrapped = Object.assign(new Error('Failed query: select $1\nparams: secret-1'), {
      cause: Object.assign(new Error('boom'), { code: 'XX000' }),
      query: 'select $1',
      params: ['secret-1'],
    })

    const redacted = redactQueryError(wrapped)

    expect(redacted).not.toBe(wrapped)
    expect(redacted.message).toBe('boom')
    expect(postgresErrorCode(redacted)).toBe('XX000')
    expect(redacted.cause).toBeUndefined()
    expect(inspect(redacted, { depth: null })).not.toContain('secret-1')
    expect(inspect(redacted, { depth: null })).not.toContain('select $1')
  })

  it('leaves code absent when the wrapped error has none', () => {
    const wrapped = new Error('Failed query: params: secret-1', { cause: new Error('connection lost') })

    const redacted = redactQueryError(wrapped)

    expect(redacted.message).toBe('connection lost')
    expect('code' in redacted).toBe(false)
  })

  it('uses a fixed message for an unwrapped error, whose message may hold the SQL', () => {
    const redacted = redactQueryError(new Error('params: secret-2'))

    expect(redacted.message).toBe('database query failed')
    expect(inspect(redacted, { depth: null })).not.toContain('secret-2')
  })

  it('takes the message of the innermost cause in a deeper chain', () => {
    const chain = new Error('outer params: secret-4', { cause: new Error('middle params: secret-4', { cause: new Error('inner') }) })

    const redacted = redactQueryError(chain)

    expect(redacted.message).toBe('inner')
    expect(inspect(redacted, { depth: null })).not.toContain('secret-4')
  })

  it.each([null, undefined])('uses a fixed message for a thrown %s', (thrown) => {
    expect(redactQueryError(thrown).message).toBe('database query failed')
  })

  it('uses a fixed message for a non-Error value', () => {
    const redacted = redactQueryError('params: secret-3')

    expect(redacted.message).toBe('database query failed')
    expect(inspect(redacted, { depth: null })).not.toContain('secret-3')
  })
})
