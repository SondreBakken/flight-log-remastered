import { beforeEach, describe, expect, it, vi } from 'vitest'
import { notFound } from 'next/navigation'

const mockConnection = vi.hoisted(() => vi.fn())
vi.mock('next/server', () => ({ connection: mockConnection }))

import { deferToRequestOnFailure } from './defer-to-request-on-failure'

describe('deferToRequestOnFailure', () => {
  beforeEach(() => {
    mockConnection.mockReset()
  })

  it('resolves the loaded value without calling connection', async () => {
    await expect(deferToRequestOnFailure(Promise.resolve('loaded'))).resolves.toBe('loaded')
    expect(mockConnection).not.toHaveBeenCalled()
  })

  it('rejects at once with a Next control-flow error, without calling connection', async () => {
    mockConnection.mockImplementation(() => new Promise(() => {}))
    let controlFlowError: unknown
    try {
      notFound()
    } catch (error) {
      controlFlowError = error
    }

    await expect(deferToRequestOnFailure(Promise.reject(controlFlowError))).rejects.toBe(controlFlowError)
    expect(mockConnection).not.toHaveBeenCalled()
  })
})
