import { once } from 'events'
import { describe, expect, it } from 'vitest'
import { logger } from '../tools/logger'

// Read the formatted line that Winston sends to its console transport.
const logError = async (message: string, ...args: unknown[]): Promise<string> => {
  const output = once(logger, 'data')
  logger.error(message, ...args)
  const [info] = await output
  return info[Symbol.for('message')]
}

describe('console logger', () => {
  it('includes an error message exactly once', async () => {
    expect(await logError('Failed with:', new Error('disk full'))).toMatch(/Failed with: disk full$/)
  })

  it('keeps the reason when a caller passes err.message', async () => {
    expect(await logError('Send failed:', 'connection closed')).toMatch(/Send failed: connection closed$/)
  })

  it('prints all extra arguments in order', async () => {
    expect(await logError('Upload failed:', 413, 'too large')).toMatch(/Upload failed: 413 too large$/)
  })

  it('keeps arguments after an error without repeating the error', async () => {
    expect(await logError('Failed with:', new Error('disk full'), 'on upload')).toMatch(/Failed with: disk full on upload$/)
  })
})
