import express from 'express'
import request from 'supertest'
import { describe, it, expect } from 'vitest'
import { errorHandler } from '../middlewares/errorHandler'
import { ForbiddenError } from '../errors/ForbiddenError'

/** An app whose only route fails with `error`, answered by the error handler. */
const failingWith = (error: Error) =>
  express()
    .get('/', () => {
      throw error
    })
    .use(errorHandler)

describe('errorHandler', () => {
  it('answers a ForbiddenError with 403 and its message', async () => {
    const res = await request(failingWith(new ForbiddenError('Forbidden.'))).get('/')

    expect(res.status).toBe(403)
    expect(res.body).toEqual({ message: 'Forbidden.' })
  })
})
