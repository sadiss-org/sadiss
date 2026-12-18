import { Types } from 'mongoose'
import { SadissPerformance } from '../models/sadissPerformance'
import { createTestPerformance, createTestTrack, createTestTrackPerformance, generateMockId } from './testUtils'
import { Track, TrackPerformance } from '../models'
import { describe, it, expect, vi } from 'vitest'
import { agent } from './setupTests'
import { mockUser } from './setupTests'

describe('performanceController test', () => {
  describe('POST /api/performances', () => {
    it('should get performances from DB if deleted !== true', async () => {
      const performanceId = await createTestPerformance()

      let res = await agent.get('/api/performances').expect(200)

      const data = JSON.parse(res.text)
      expect(Array.isArray(data.performances)).toBe(true)
      expect(data.performances.length).toBeGreaterThan(0)

      expect(data.performances[0]).toHaveProperty('_id')
      expect(data.performances[0]).toHaveProperty('name')
      expect(data.performances[0]['_id']).toBe(performanceId.toString())

      // Delete the performance
      await agent.post(`/api/performance/delete/${performanceId}`).send()

      // Check if the performance is no longer in response
      res = await agent.get('/api/performances').expect(200)
      expect(res.body.performances.length).toBe(0)
    })
  })

  describe('GET /api/own-performances', () => {
    it('should get own performances from DB if deleted !== true', async () => {
      const performanceId = await createTestPerformance()

      let res = await agent.get('/api/own-performances').expect(200)

      const data = JSON.parse(res.text)
      expect(Array.isArray(data.performances)).toBe(true)
      expect(data.performances.length).toBeGreaterThan(0)

      expect(data.performances[0]).toHaveProperty('_id')
      expect(data.performances[0]).toHaveProperty('name')
      expect(data.performances[0]['_id']).toBe(performanceId.toString())

      // Delete the performance
      await agent.post(`/api/performance/delete/${performanceId}`).send()

      // Check if the performance is no longer in response
      res = await agent.get('/api/own-performances').expect(200)
      expect(res.body.performances.length).toBe(0)
    })
  })

  describe('GET /api/performance/:id', () => {
    const someoneElsesPerformance = (isPublic: boolean) =>
      SadissPerformance.create({ name: 'not mine', creator: generateMockId(), isPublic })

    it('answers for a private performance of ones own', async () => {
      const performanceId = await createTestPerformance(false)

      const res = await agent.get(`/api/performance/${performanceId}`).expect(200)

      expect(res.body.performance.name).toBe('test performance')
    })

    it("answers for someone else's public performance", async () => {
      const { _id } = await someoneElsesPerformance(true)

      const res = await agent.get(`/api/performance/${_id}`).expect(200)

      expect(res.body.performance.name).toBe('not mine')
    })

    it("answers 404 for someone else's private performance, as if it did not exist", async () => {
      const { _id } = await someoneElsesPerformance(false)

      const res = await agent.get(`/api/performance/${_id}`)

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ message: 'Performance not found.' })
    })
  })

  describe('POST /api/performance/create', () => {
    it('should return a 400 error if invalid data is provided', async () => {
      const res = await agent.post('/api/performance/create').send({})

      expect(res.status).toBe(400)
      expect(res.body).toEqual({ message: 'Performance name is required.' })
    })

    it('should save a new performance to the database and return the saved data', async () => {
      const performanceData = { name: 'Test Performance', isPublic: true }

      const res = await agent.post('/api/performance/create').send(performanceData)

      expect(res.status).toBe(201)

      const savedPerformance = await SadissPerformance.findOne({ name: 'Test Performance' })
      expect(savedPerformance).toBeDefined()
      expect(savedPerformance!.name).toBe('Test Performance')
      expect(savedPerformance!.isPublic).toBe(true)
      expect(savedPerformance!.creator.toString()).toEqual(mockUser.id.toString())
    })

    it('should save a new performance to the database and return the saved data if isPublic is not provided', async () => {
      const performanceData = { name: 'Test Performance 2' }

      const res = await agent.post('/api/performance/create').send(performanceData)

      expect(res.status).toBe(201)

      const savedPerformance = await SadissPerformance.findOne({ name: 'Test Performance 2' })
      expect(savedPerformance).toBeDefined()
      expect(savedPerformance!.name).toBe('Test Performance 2')
      expect(savedPerformance!.isPublic).toBe(false)
      expect(savedPerformance!.creator.toString()).toEqual(mockUser.id.toString())
    })

    it('should return a 500 error if there is a server error', async () => {
      vi.spyOn(SadissPerformance.prototype, 'save').mockImplementationOnce(() => {
        throw new Error('Server error')
      })

      const res = await agent.post('/api/performance/create').send({ name: 'Test Performance' })

      expect(res.status).toBe(500)
    })
  })

  describe('POST /api/performance/delete/:id', () => {
    it('should return a 400 error if invalid id is provided', async () => {
      const res = await agent.post('/api/performance/delete/123').send()

      expect(res.status).toBe(400)
      expect(res.body).toEqual({ message: 'Invalid performanceId provided.' })
    })

    it('should return a 404 error if performance is not found', async () => {
      const res = await agent.post(`/api/performance/delete/${generateMockId()}`).send()

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ message: 'Performance not found.' })
    })

    it('should return a 500 error if there is a server error', async () => {
      vi.spyOn(SadissPerformance, 'findOne').mockImplementationOnce(() => {
        throw new Error('Server error')
      })

      const res = await agent.post(`/api/performance/delete/${generateMockId()}`).send()

      expect(res.status).toBe(500)
    })

    it('should soft delete a performance and all its trackperformances', async () => {
      const { performanceId, trackPerformances } = await createTestTrackPerformance()

      const res = await agent.post(`/api/performance/delete/${performanceId}`).send()

      expect(res.status).toBe(200)

      const deletedPerformance = await SadissPerformance.findById(performanceId)
      expect(deletedPerformance!.deleted).toBe(true)
      expect(deletedPerformance!.deletedAt).toBeTruthy()
      expect(deletedPerformance!.deletedBy.toString()).toEqual(mockUser.id.toString())

      const updatedTrackPerformance = await TrackPerformance.find({ _id: trackPerformances[0]._id })

      expect(updatedTrackPerformance[0].deleted).toBe(true)
      expect(updatedTrackPerformance[0].deletedAt).toBeTruthy()
      expect(updatedTrackPerformance[0].deletedBy.toString()).toEqual(mockUser.id.toString())
    })
  })

  describe('POST /api/performance/edit/:id', () => {
    it('should return a 400 error if invalid id is provided', async () => {
      const res = await agent.post('/api/performance/edit/123').send()

      expect(res.status).toBe(400)
      expect(res.body).toEqual({ message: 'Invalid performanceId provided.' })
    })

    it('should return a 404 error if performance is not found', async () => {
      const res = await agent.post(`/api/performance/edit/${generateMockId()}`).send()

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ message: 'Performance not found.' })
    })

    it('should return a 500 error if there is a server error', async () => {
      vi.spyOn(SadissPerformance, 'findOne').mockImplementationOnce(() => {
        throw new Error('Server error')
      })

      const res = await agent.post(`/api/performance/edit/${generateMockId()}`).send()

      expect(res.status).toBe(500)
    })

    describe('a public performance holds only public tracks', () => {
      const createPrivatePerformanceHolding = async (trackNames: string[], privateTrackNames: string[]) => {
        const performanceId = await createTestPerformance(false)
        for (const name of trackNames) {
          const track = await createTestTrack('partials')
          await Track.findByIdAndUpdate(track._id, { name, isPublic: !privateTrackNames.includes(name) })
          await agent
            .post('/api/add-tracks-to-performance')
            .send({ trackIds: [track._id], performanceId })
            .expect(201)
        }
        return performanceId
      }

      it('should refuse to make a performance public while it holds private tracks, without naming them, and store nothing', async () => {
        const performanceId = await createPrivatePerformanceHolding(['Choir A', 'Drone B', 'Speech C'], ['Choir A', 'Speech C'])

        const res = await agent
          .post(`/api/performance/edit/${performanceId}`)
          .send({ name: 'renamed', isPublic: true })
          .expect(400)

        expect(res.body.message).toContain('A public performance can hold only public tracks')
        expect(res.body.message).toContain('this performance holds private tracks')
        expect(res.body.message).toContain('remove them from it or make them public')
        expect(res.body.message).not.toContain('Choir A')
        expect(res.body.message).not.toContain('Speech C')
        expect(res.body.message).not.toContain('Drone B')
        expect(res.body.message).not.toContain(mockUser.username)
        const stored = await SadissPerformance.findById(performanceId).lean()
        expect(stored!.isPublic).toBe(false)
        expect(stored!.name).toBe('test performance')
      })

      it("should answer a non-boolean isPublic with the field's own validation error, not the rule", async () => {
        const performanceId = await createPrivatePerformanceHolding(['Choir A'], ['Choir A'])

        const res = await agent.post(`/api/performance/edit/${performanceId}`).send({ isPublic: null }).expect(400)

        expect(res.body.message).toBe('Say whether the performance is public or private.')
      })

      it('should make a performance public whose tracks are all public', async () => {
        const performanceId = await createPrivatePerformanceHolding(['Choir A', 'Drone B'], [])

        await agent.post(`/api/performance/edit/${performanceId}`).send({ isPublic: true }).expect(200)

        const stored = await SadissPerformance.findById(performanceId).lean()
        expect(stored!.isPublic).toBe(true)
      })
    })

    it('should update a performance in the database', async () => {
      const performanceId = await createTestPerformance()

      const res = await agent.post(`/api/performance/edit/${performanceId}`).send({ name: 'Updated Performance' })

      expect(res.status).toBe(200)

      const updatedPerformance = await SadissPerformance.findById(performanceId)
      expect(updatedPerformance).toBeDefined()
      expect(updatedPerformance!.name).toBe('Updated Performance')
    })
  })

  // Someone else's public performance can be seen but not changed: 403. Their private
  // one cannot be seen, so it is answered as if it did not exist: 404.
  describe.each([
    { kind: 'public', isPublic: true, status: 403, body: { message: 'Only its creator may change this performance.' } },
    { kind: 'private', isPublic: false, status: 404, body: { message: 'Performance not found.' } }
  ])("someone else's $kind performance", ({ isPublic, status, body }) => {
    const someoneElsesPerformance = () => SadissPerformance.create({ name: 'not mine', creator: generateMockId(), isPublic })

    it(`cannot be edited: ${status}`, async () => {
      const { _id } = await someoneElsesPerformance()

      const res = await agent.post(`/api/performance/edit/${_id}`).send({ name: 'renamed' })

      expect(res.status).toBe(status)
      expect(res.body).toEqual(body)
      expect((await SadissPerformance.findById(_id))!.name).toBe('not mine')
    })

    it(`cannot be deleted: ${status}`, async () => {
      const { _id } = await someoneElsesPerformance()

      const res = await agent.post(`/api/performance/delete/${_id}`)

      expect(res.status).toBe(status)
      expect(res.body).toEqual(body)
      expect((await SadissPerformance.findById(_id))!.deleted).toBeUndefined()
    })
  })

  describe('a failure while reading or saving performances', () => {
    it('answers 500 with a message when listing performances', async () => {
      vi.spyOn(SadissPerformance, 'find').mockImplementationOnce(() => {
        throw new Error('Server error')
      })

      const res = await agent.get('/api/performances').expect(500)

      expect(res.body).toEqual({ message: 'An unexpected error occurred.' })
    })

    it('answers 500 with a message when listing own performances', async () => {
      vi.spyOn(SadissPerformance, 'find').mockImplementationOnce(() => {
        throw new Error('Server error')
      })

      const res = await agent.get('/api/own-performances').expect(500)

      expect(res.body).toEqual({ message: 'An unexpected error occurred.' })
    })
  })

  describe('deleting a performance', () => {
    it('answers 409 while it plays and deletes nothing, and deletes it once playback stopped', async () => {
      const { tracks, performanceId, trackPerformances } = await createTestTrackPerformance()
      await agent.post('/api/track/start').send({ trackId: tracks[0]._id, performanceId }).expect(200)

      try {
        const res = await agent.post(`/api/performance/delete/${performanceId}`)

        expect(res.status).toBe(409)
        expect(res.body).toEqual({ message: 'This performance is playing. Stop playback before deleting it.' })
        expect((await SadissPerformance.findById(performanceId))!.deleted).toBeUndefined()
        expect((await TrackPerformance.findById(trackPerformances[0]._id))!.deleted).toBeUndefined()
      } finally {
        await agent.post('/api/track/stop').send({ performanceId }).expect(200)
      }

      await agent.post(`/api/performance/delete/${performanceId}`).expect(200)
    })

    it('keeps when and by whom an already removed track was removed', async () => {
      const { performanceId, trackPerformances } = await createTestTrackPerformance(2)
      const removedEarlier = new Date('2026-01-01T00:00:00Z')
      const someoneElse = generateMockId()
      await TrackPerformance.updateOne(
        { _id: trackPerformances[0]._id },
        { deleted: true, deletedAt: removedEarlier, deletedBy: someoneElse }
      )

      await agent.post(`/api/performance/delete/${performanceId}`).expect(200)

      const removed = await TrackPerformance.findById(trackPerformances[0]._id)
      expect(removed!.deletedAt).toEqual(removedEarlier)
      expect(removed!.deletedBy.toString()).toBe(someoneElse.toString())
      expect((await TrackPerformance.findById(trackPerformances[1]._id))!.deleted).toBe(true)
    })
  })
})

export {}
