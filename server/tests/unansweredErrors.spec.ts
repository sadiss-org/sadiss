import { describe, it, expect, vi } from 'vitest'
import request from 'supertest'
import { app } from '../server'
import * as authService from '../services/authService'
import { agent, mockUser } from './setupTests'

describe('requests that used to get no answer', () => {
  it('a login that fails after the password was checked answers 500 with a message', async () => {
    vi.spyOn(authService, 'generateToken').mockImplementationOnce(() => {
      throw new Error('Server error')
    })

    const res = await request(app).post('/login').send({ email: mockUser.email, password: mockUser.password }).timeout(3000)

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ message: 'An unexpected error occurred.' })
  })

  it('a route that does not exist answers 404 with a message', async () => {
    const res = await agent.get('/no-such-route').timeout(3000)

    expect(res.status).toBe(404)
    expect(res.body).toEqual({ message: 'Not found.' })
  })

  it('an API route that does not exist answers 404 with a message to a logged-in caller', async () => {
    const res = await agent.get('/api/no-such-route').timeout(3000)

    expect(res.status).toBe(404)
    expect(res.body).toEqual({ message: 'Not found.' })
  })
})
