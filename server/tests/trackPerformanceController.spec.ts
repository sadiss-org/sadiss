import { SadissPerformance, Track } from '../models'
import { TrackPerformance } from '../models/trackPerformance'
import { createTestPerformance, createTestTrack, createTestTrackPerformance, generateMockId } from './testUtils'
import { describe, it, expect, vi } from 'vitest'
import { agent } from './setupTests'
import { mockUser } from './setupTests'

describe('trackPerformanceController test', () => {
  describe('addTracksToPerformance function', () => {
    it('should return a 201 status and the saved TrackPerformance data on success', async () => {
      const { _id: trackId } = await createTestTrack()
      const performanceId = await createTestPerformance()

      const trackPerformanceData = { trackIds: [trackId], performanceId }
      await agent.post('/api/add-tracks-to-performance').send(trackPerformanceData).expect(201)

      const savedTrackPerformance = await TrackPerformance.findOne({ track: trackId, performance: performanceId })
      expect(savedTrackPerformance).toBeDefined()
      expect(savedTrackPerformance!.sortOrder).toBe(1)
    })

    it('should set the sortOrder of the TrackPerformance to the number of TrackPerformances in the performance + 1', async () => {
      const { _id: trackId } = await createTestTrack()
      const performanceId = await createTestPerformance()

      const trackPerformanceData = { trackIds: [trackId], performanceId }
      const res = await agent.post('/api/add-tracks-to-performance').send(trackPerformanceData).expect(201)

      const savedTrackPerformance = await TrackPerformance.findOne({ track: trackId, performance: performanceId })
      expect(savedTrackPerformance).toBeDefined()
      expect(savedTrackPerformance!.sortOrder).toBe(1)

      const { _id: trackId2 } = await createTestTrack()
      const trackPerformanceData2 = { trackIds: [trackId2], performanceId }
      const res2 = await agent.post('/api/add-tracks-to-performance').send(trackPerformanceData2).expect(201)

      const savedTrackPerformance2 = await TrackPerformance.findOne({ track: trackId2, performance: performanceId })
      expect(savedTrackPerformance2).toBeDefined()
      expect(savedTrackPerformance2!.sortOrder).toBe(2)
    })

    it('should set the startTime of the TrackPerformance to 0', async () => {
      const { _id: trackId } = await createTestTrack()
      const performanceId = await createTestPerformance()

      const trackPerformanceData = { trackIds: [trackId], performanceId }
      const res = await agent.post('/api/add-tracks-to-performance').send(trackPerformanceData).expect(201)

      const savedTrackPerformance = await TrackPerformance.findOne({ track: trackId, performance: performanceId })
      expect(savedTrackPerformance).toBeDefined()
      expect(savedTrackPerformance!.startTime).toBe(0)
    })

    it('can take an array of trackIds, create a trackPerformance for each of them, and set the sort order correctly', async () => {
      const { _id: trackId1 } = await createTestTrack()
      const { _id: trackId2 } = await createTestTrack()
      const performanceId = await createTestPerformance()

      const trackPerformanceData = { trackIds: [trackId1, trackId2], performanceId }
      const res = await agent.post('/api/add-tracks-to-performance').send(trackPerformanceData).expect(201)

      const savedTrackPerformance1 = await TrackPerformance.findOne({ track: trackId1, performance: performanceId })
      expect(savedTrackPerformance1).toBeDefined()
      expect(savedTrackPerformance1!.sortOrder).toBe(1)
      expect(savedTrackPerformance1!.startTime).toBe(0)

      const savedTrackPerformance2 = await TrackPerformance.findOne({ track: trackId2, performance: performanceId })
      expect(savedTrackPerformance2).toBeDefined()
      expect(savedTrackPerformance2!.sortOrder).toBe(2)
      expect(savedTrackPerformance2!.startTime).toBe(0)
    })

    it('can add the same track twice to a private performance', async () => {
      const { _id: trackId } = await createTestTrack()
      const performanceId = await createTestPerformance(false)

      await agent
        .post('/api/add-tracks-to-performance')
        .send({ trackIds: [trackId, trackId], performanceId })
        .expect(201)

      expect(await TrackPerformance.countDocuments({ track: trackId, performance: performanceId })).toBe(2)
    })

    it('can add the same track twice to a public performance', async () => {
      const { _id: trackId } = await createTestTrack()
      const performanceId = await createTestPerformance(true)

      await agent
        .post('/api/add-tracks-to-performance')
        .send({ trackIds: [trackId, trackId], performanceId })
        .expect(201)

      expect(await TrackPerformance.countDocuments({ track: trackId, performance: performanceId })).toBe(2)
    })

    it('should return a 400 error if trackIds is not a list of ids', async () => {
      const performanceId = await createTestPerformance()

      await agent.post('/api/add-tracks-to-performance').send({ trackIds: 'abc', performanceId }).expect(400)
      await agent
        .post('/api/add-tracks-to-performance')
        .send({ trackIds: [{}], performanceId })
        .expect(400)
      expect(await TrackPerformance.countDocuments({ performance: performanceId })).toBe(0)
    })

    it('should return a 404 error for a deleted track', async () => {
      const { _id: trackId } = await createTestTrack()
      await Track.updateOne({ _id: trackId }, { deleted: true })
      const performanceId = await createTestPerformance()

      const res = await agent.post('/api/add-tracks-to-performance').send({ trackIds: [trackId], performanceId })

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ message: 'One or more tracks not found' })
      expect(await TrackPerformance.countDocuments({ performance: performanceId })).toBe(0)
    })

    it('should return a 400 error if no performanceId is provided', async () => {
      const track = await createTestTrack()
      const trackPerformanceData = { track: track }
      const res = await agent.post('/api/add-tracks-to-performance').send(trackPerformanceData)
      expect(res.status).toBe(400)
    })

    it('should return a 400 error if no trackIds are provided', async () => {
      const performanceId = await createTestPerformance()
      const trackPerformanceData = { performanceId }
      const res = await agent.post('/api/add-tracks-to-performance').send(trackPerformanceData)
      expect(res.status).toBe(400)
    })

    it('should return a 400 error if a non-public track is added to a public performance', async () => {
      const performance = await SadissPerformance.create({
        name: 'Test performance',
        isPublic: true,
        creator: mockUser.id
      })
      const track = await Track.create({
        name: 'Test track',
        isPublic: false,
        creator: mockUser.id,
        mode: 'choir',
        waveform: 'sine'
      })
      const trackPerformanceData = { trackIds: [track._id], performanceId: performance._id }
      const res = await agent.post('/api/add-tracks-to-performance').send(trackPerformanceData)
      expect(res.status).toBe(400)
      expect(res.body.message).toContain('Test track')
      expect(res.body.message).toContain('A public performance can hold only public tracks')
      expect(await TrackPerformance.countDocuments({ performance: performance._id })).toBe(0)
    })

    it('should name every private track when several are added to a public performance, and add none', async () => {
      const performanceId = await createTestPerformance(true)
      const trackIds = []
      for (const [name, isPublic] of [
        ['Choir A', false],
        ['Drone B', true],
        ['Speech C', false]
      ] as const) {
        trackIds.push((await Track.create({ name, isPublic, creator: mockUser.id, mode: 'choir', waveform: 'sine' }))._id)
      }

      const res = await agent.post('/api/add-tracks-to-performance').send({ trackIds, performanceId }).expect(400)

      expect(res.body.message).toContain('Choir A')
      expect(res.body.message).toContain('Speech C')
      expect(res.body.message).not.toContain('Drone B')
      expect(await TrackPerformance.countDocuments({ performance: performanceId })).toBe(0)
    })

    it('should answer 500 without internal text when the rule cannot read the database', async () => {
      const performanceId = await createTestPerformance(true)
      const { _id: trackId } = await createTestTrack()
      const lostConnection = () => {
        throw new Error('connection to the database was lost')
      }
      vi.spyOn(Track, 'find').mockImplementation(lostConnection)
      vi.spyOn(Track, 'findOne').mockImplementation(lostConnection)

      const res = await agent.post('/api/add-tracks-to-performance').send({ trackIds: [trackId], performanceId })
      vi.restoreAllMocks()

      expect(res.status).toBe(500)
      expect(res.body.message).toBe('An unexpected error occurred.')
      expect(await TrackPerformance.countDocuments({ performance: performanceId })).toBe(0)
    })

    it.each([true, false])('should add the same track twice (performance public: %s)', async (isPublic) => {
      const { _id: trackId } = await createTestTrack()
      const performanceId = await createTestPerformance(isPublic)

      await agent
        .post('/api/add-tracks-to-performance')
        .send({ trackIds: [trackId, trackId], performanceId })
        .expect(201)

      expect(await TrackPerformance.countDocuments({ performance: performanceId })).toBe(2)
    })

    it.each([true, false])('should not add a deleted track (performance public: %s)', async (isPublic) => {
      const { _id: trackId } = await createTestTrack()
      await Track.findByIdAndUpdate(trackId, { deleted: true })
      const performanceId = await createTestPerformance(isPublic)

      await agent
        .post('/api/add-tracks-to-performance')
        .send({ trackIds: [trackId], performanceId })
        .expect(404)

      expect(await TrackPerformance.countDocuments({ performance: performanceId })).toBe(0)
    })

    it('should return a 500 error if there is an error while creating a TrackPerformance record', async () => {
      vi.spyOn(TrackPerformance, 'insertMany').mockImplementationOnce(() => {
        throw new Error('Server error')
      })

      const { _id: trackId } = await createTestTrack()
      const performanceId = await createTestPerformance()

      const trackPerformanceData = { trackIds: [trackId], performanceId }
      await agent.post('/api/add-tracks-to-performance').send(trackPerformanceData).expect(500)
    })
  })

  describe('POST /api/track-performance/update-order', () => {
    it('Should update the order of all TrackPerformances of the performance and return 200', async () => {
      const { trackPerformances } = await createTestTrackPerformance(2)

      const { _id: id1, sortOrder: sortOrder1 } = trackPerformances[0]
      const { _id: id2, sortOrder: sortOrder2 } = trackPerformances[1]

      const reSortRequestObject = {
        trackPerformances: [
          { trackPerformanceId: id1, sortOrder: sortOrder2 },
          { trackPerformanceId: id2, sortOrder: sortOrder1 }
        ]
      }

      await agent.post('/api/track-performance/update-order').send(reSortRequestObject).expect(200)

      const trackPerformance1 = await TrackPerformance.find({ _id: id1 })
      const trackPerformance2 = await TrackPerformance.find({ _id: id2 })

      expect(trackPerformance1[0].sortOrder).toBe(sortOrder2)
      expect(trackPerformance2[0].sortOrder).toBe(sortOrder1)
    })

    it('Should return 400 if the request body contains invalid data', async () => {
      const performanceId = await createTestPerformance()
      const { _id: trackId } = await createTestTrack()
      const { _id: trackId2 } = await createTestTrack()

      await agent
        .post('/api/add-tracks-to-performance')
        .send({ trackIds: [trackId, trackId2], performanceId })
        .expect(201)

      const res = await agent.get(`/api/performance/${performanceId}/with-tracks`).expect(200)

      const reSortRequestObject = {
        trackPerformances: [
          { trackPerformanceId: res.body.performance.tracks[0].trackPerformanceId, sortOrder: 2 },
          { trackPerformanceId: res.body.performance.tracks[1].trackPerformanceId }
        ]
      }

      await agent.post('/api/track-performance/update-order').send(reSortRequestObject).expect(400)
    })
  })

  describe('POST /api/track-performance/set-start-time', () => {
    it('should set the startTime of the TrackPerformance to the provided value', async () => {
      const { trackPerformances } = await createTestTrackPerformance()
      const { _id: trackPerformanceId } = trackPerformances[0]

      const trackPerformance = await TrackPerformance.findById(trackPerformanceId)
      expect(trackPerformance).toBeDefined()
      expect(trackPerformance!.startTime).toBe(0)

      const startTime = 10
      const res = await agent
        .post('/api/track-performance/set-start-time')
        .send({ trackPerformanceId: trackPerformanceId, startTime })
        .expect(200)

      expect(res.body.trackPerformance.startTime).toBe(startTime)

      const updatedTrackPerformance = await TrackPerformance.findById(trackPerformanceId)
      expect(updatedTrackPerformance!.startTime).toBe(startTime)
    })

    it('should return only the link without a populated track', async () => {
      const { tracks, trackPerformances } = await createTestTrackPerformance()
      const { _id: trackPerformanceId } = trackPerformances[0]

      const res = await agent
        .post('/api/track-performance/set-start-time')
        .send({ trackPerformanceId, startTime: 10 })
        .expect(200)

      expect(res.body.trackPerformance.startTime).toBe(10)
      expect(res.body.trackPerformance.track).toBe(tracks[0]._id.toString())
    })

    it('should answer 404 for a track the caller cannot see and not change the start time', async () => {
      const performanceId = await createTestPerformance(false)
      const track = await Track.create({
        name: 'not mine',
        isPublic: false,
        creator: generateMockId(),
        mode: 'choir',
        waveform: 'sine'
      })
      const trackPerformance = await TrackPerformance.create({
        track: track._id,
        performance: performanceId,
        sortOrder: 1,
        startTime: 0
      })

      const res = await agent
        .post('/api/track-performance/set-start-time')
        .send({ trackPerformanceId: trackPerformance._id, startTime: 10 })

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ message: 'Track not found.' })
      expect((await TrackPerformance.findById(trackPerformance._id))!.startTime).toBe(0)
    })

    it('should return 400 if the provided startTime is less than 0', async () => {
      const { trackPerformances } = await createTestTrackPerformance()
      const { _id: trackPerformanceId } = trackPerformances[0]

      const trackPerformance = await TrackPerformance.findById(trackPerformanceId)
      expect(trackPerformance).toBeDefined()
      expect(trackPerformance!.startTime).toBe(0)

      const startTime = -1
      await agent
        .post('/api/track-performance/set-start-time')
        .send({ trackPerformanceId: trackPerformanceId, startTime })
        .expect(400)
    })

    it('should return 400 if the provided trackPerformanceId is not a valid ObjectId', async () => {
      const { trackPerformances } = await createTestTrackPerformance()

      const { _id: trackPerformanceId } = trackPerformances[0]

      const trackPerformance = await TrackPerformance.findById(trackPerformanceId)
      expect(trackPerformance).toBeDefined()
      expect(trackPerformance!.startTime).toBe(0)

      const startTime = 10
      await agent
        .post('/api/track-performance/set-start-time')
        .send({ trackPerformanceId: 'invalidObjectId', startTime })
        .expect(400)
    })

    it('should return 400 if the provided data is invalid', async () => {
      const { trackPerformances } = await createTestTrackPerformance()
      const { _id: trackPerformanceId } = trackPerformances[0]

      await agent
        .post('/api/track-performance/set-start-time')
        .send({ trackPerformanceId, startTime: 'invalidStartTime' })
        .expect(400)
    })
  })

  describe('POST /api/track-performance/delete', () => {
    it('should soft delete the TrackPerformance and return 200', async () => {
      const { trackPerformances } = await createTestTrackPerformance()
      const { _id: trackPerformanceId } = trackPerformances[0]

      await agent.post('/api/track-performance/delete').send({ trackPerformanceId }).expect(200)

      expect((await TrackPerformance.findById(trackPerformanceId))!.deleted).toBe(true)
    })
  })

  // Someone else's public performance can be seen but not changed: 403. Their private
  // one cannot be seen, so it is answered as if it did not exist: 404.
  describe.each([
    { kind: 'public', isPublic: true, status: 403, body: { message: 'Only its creator may change this performance.' } },
    { kind: 'private', isPublic: false, status: 404, body: { message: 'Performance not found.' } }
  ])("someone else's $kind performance", ({ isPublic, status, body }) => {
    const someoneElsesPerformance = () => SadissPerformance.create({ name: 'not mine', creator: generateMockId(), isPublic })

    const someoneElsesTrackPerformance = async () => {
      const performance = await someoneElsesPerformance()
      const { _id: trackId } = await createTestTrack()
      return TrackPerformance.create({ track: trackId, performance: performance._id, sortOrder: 1, startTime: 0 })
    }

    it(`cannot have tracks added to it: ${status}`, async () => {
      const { _id: performanceId } = await someoneElsesPerformance()
      const { _id: trackId } = await createTestTrack()

      const res = await agent.post('/api/add-tracks-to-performance').send({ trackIds: [trackId], performanceId })

      expect(res.status).toBe(status)
      expect(res.body).toEqual(body)
      expect(await TrackPerformance.countDocuments({ performance: performanceId })).toBe(0)
    })

    it(`cannot have its tracks reordered, even alongside a track of a performance of ones own: ${status}`, async () => {
      const theirs = await someoneElsesTrackPerformance()
      const { trackPerformances } = await createTestTrackPerformance()
      const mine = trackPerformances[0]

      const res = await agent.post('/api/track-performance/update-order').send({
        trackPerformances: [
          { trackPerformanceId: mine._id, sortOrder: 7 },
          { trackPerformanceId: theirs._id, sortOrder: 9 }
        ]
      })

      expect(res.status).toBe(status)
      expect(res.body).toEqual(body)
      expect((await TrackPerformance.findById(theirs._id))!.sortOrder).toBe(1)
      expect((await TrackPerformance.findById(mine._id))!.sortOrder).toBe(mine.sortOrder)
    })

    it(`cannot have the start time of a track set: ${status}`, async () => {
      const theirs = await someoneElsesTrackPerformance()

      const res = await agent
        .post('/api/track-performance/set-start-time')
        .send({ trackPerformanceId: theirs._id, startTime: 10 })

      expect(res.status).toBe(status)
      expect(res.body).toEqual(body)
      expect((await TrackPerformance.findById(theirs._id))!.startTime).toBe(0)
    })

    it(`cannot have a track removed: ${status}`, async () => {
      const theirs = await someoneElsesTrackPerformance()

      const res = await agent.post('/api/track-performance/delete').send({ trackPerformanceId: theirs._id })

      expect(res.status).toBe(status)
      expect(res.body).toEqual(body)
      expect((await TrackPerformance.findById(theirs._id))!.deleted).toBeUndefined()
    })
  })

  describe('a deleted performance of ones own', () => {
    it('cannot have tracks added to it: 404', async () => {
      const performanceId = await createTestPerformance()
      await SadissPerformance.updateOne({ _id: performanceId }, { deleted: true })
      const { _id: trackId } = await createTestTrack()

      const res = await agent.post('/api/add-tracks-to-performance').send({ trackIds: [trackId], performanceId })

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ message: 'Performance not found.' })
    })
  })

  describe("someone else's private track", () => {
    it('cannot be added to a performance of ones own, and is answered as if it did not exist', async () => {
      const performanceId = await createTestPerformance(false)
      const track = await Track.create({
        name: 'not mine',
        isPublic: false,
        creator: generateMockId(),
        mode: 'choir',
        waveform: 'sine'
      })

      const res = await agent.post('/api/add-tracks-to-performance').send({ trackIds: [track._id], performanceId })

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ message: 'One or more tracks not found' })
      expect(await TrackPerformance.countDocuments({ performance: performanceId })).toBe(0)
    })
  })

  // A number passes mongoose's isValidObjectId but cannot be cast to an ObjectId.
  describe('an id that is not a 24-character hex string', () => {
    it('is refused as a performanceId with 400', async () => {
      const { _id: trackId } = await createTestTrack()
      await agent
        .post('/api/add-tracks-to-performance')
        .send({ trackIds: [trackId], performanceId: 123 })
        .expect(400)
    })

    it('is refused as a trackId with 400', async () => {
      const performanceId = await createTestPerformance()
      await agent
        .post('/api/add-tracks-to-performance')
        .send({ trackIds: [123], performanceId })
        .expect(400)
    })

    it('is refused as a trackPerformanceId with 400', async () => {
      await agent.post('/api/track-performance/set-start-time').send({ trackPerformanceId: 123, startTime: 0 }).expect(400)
      await agent.post('/api/track-performance/delete').send({ trackPerformanceId: 123 }).expect(400)
      await agent
        .post('/api/track-performance/update-order')
        .send({ trackPerformances: [{ trackPerformanceId: 123, sortOrder: 1 }] })
        .expect(400)
    })
  })

  describe('a track removed from a performance of ones own', () => {
    const removed = async () => {
      const { trackPerformances } = await createTestTrackPerformance()
      const trackPerformance = trackPerformances[0]
      await TrackPerformance.updateOne({ _id: trackPerformance._id }, { deleted: true })
      return trackPerformance
    }

    it('cannot have its start time set: 404', async () => {
      const { _id: trackPerformanceId } = await removed()

      const res = await agent.post('/api/track-performance/set-start-time').send({ trackPerformanceId, startTime: 1 })

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ message: 'Track performance not found.' })
      expect((await TrackPerformance.findById(trackPerformanceId))!.startTime).toBe(0)
    })

    it('cannot be removed again: 404', async () => {
      const { _id: trackPerformanceId } = await removed()

      const res = await agent.post('/api/track-performance/delete').send({ trackPerformanceId })

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ message: 'Track performance not found.' })
    })

    it('cannot be reordered: 404', async () => {
      const { _id: trackPerformanceId, sortOrder } = await removed()

      const res = await agent
        .post('/api/track-performance/update-order')
        .send({ trackPerformances: [{ trackPerformanceId, sortOrder: sortOrder + 5 }] })

      expect(res.status).toBe(404)
      expect((await TrackPerformance.findById(trackPerformanceId))!.sortOrder).toBe(sortOrder)
    })
  })

  describe('reordering with an entry that is not valid', () => {
    it.each([
      ['a sortOrder that is not a number', 'abc'],
      ['a sortOrder of 0', 0],
      ['no sortOrder', undefined]
    ])('answers 400 for %s and saves none of the entries', async (_, badSortOrder) => {
      const { trackPerformances } = await createTestTrackPerformance(2)
      const [first, second] = trackPerformances

      const res = await agent.post('/api/track-performance/update-order').send({
        trackPerformances: [
          { trackPerformanceId: first._id, sortOrder: 9 },
          { trackPerformanceId: second._id, sortOrder: badSortOrder }
        ]
      })

      expect(res.status).toBe(400)
      expect(res.body.message).toBeTruthy()
      expect((await TrackPerformance.findById(first._id))!.sortOrder).toBe(first.sortOrder)
    })

    it('answers 400 when the list is missing', async () => {
      const res = await agent.post('/api/track-performance/update-order').send({})

      expect(res.status).toBe(400)
      expect(res.body.message).toBeTruthy()
    })
  })

  describe('removing the track that is playing', () => {
    it('answers 409 while it plays and removes nothing, and removes it once playback stopped', async () => {
      const { tracks, performanceId, trackPerformances } = await createTestTrackPerformance()
      const trackPerformanceId = trackPerformances[0]._id
      await agent.post('/api/track/start').send({ trackId: tracks[0]._id, performanceId }).expect(200)

      try {
        const res = await agent.post('/api/track-performance/delete').send({ trackPerformanceId })

        expect(res.status).toBe(409)
        expect(res.body).toEqual({ message: 'A performance is playing this track. Try again once it has stopped.' })
        expect((await TrackPerformance.findById(trackPerformanceId))!.deleted).toBeUndefined()
      } finally {
        await agent.post('/api/track/stop').send({ performanceId }).expect(200)
      }

      await agent.post('/api/track-performance/delete').send({ trackPerformanceId }).expect(200)
    })

    it('does not stop another track of the performance from being removed', async () => {
      const { tracks, performanceId, trackPerformances } = await createTestTrackPerformance(2)
      await agent.post('/api/track/start').send({ trackId: tracks[0]._id, performanceId }).expect(200)

      try {
        await agent.post('/api/track-performance/delete').send({ trackPerformanceId: trackPerformances[1]._id }).expect(200)
      } finally {
        await agent.post('/api/track/stop').send({ performanceId }).expect(200)
      }
    })
  })
})

export {}
