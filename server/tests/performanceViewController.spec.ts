import { SadissPerformance, Track, TrackPerformance } from '../models'
import { generateMockId, createTestPerformance, createTestTrackPerformance } from './testUtils'
import { agent } from './setupTests'
import { describe, it, expect, vi } from 'vitest'
import { mockUser } from './setupTests'

describe('getPerformanceWithTracks', () => {
  it('should return performance data with associated tracks in correct order', async () => {
    const { performanceId, tracks, trackPerformances } = await createTestTrackPerformance(2)

    const res = await agent.get(`/api/performance/${performanceId}/with-tracks`).expect(200)

    expect(res.body).toEqual({
      performance: {
        _id: performanceId.toString(),
        name: 'test performance',
        creator: { _id: mockUser.id.toString(), username: 'Test User' },
        tracks: [
          {
            _id: tracks[0]._id,
            chunkFileName: tracks[0].chunkFileName,
            name: 'test track',
            partialFile: {
              fileName: tracks[0].partialFile.fileName,
              origName: tracks[0].partialFile.origName
            },
            ttsFiles: [
              {
                fileName: tracks[0].ttsFiles[0].fileName,
                lang: tracks[0].ttsFiles[0].lang,
                origName: tracks[0].ttsFiles[0].origName,
                voice: tracks[0].ttsFiles[0].voice
              }
            ],
            mode: 'choir',
            waveform: 'sine',
            ttsRate: 1,
            creator: mockUser.id.toString(),
            isPublic: true,
            notes: 'test notes',
            sortOrder: 1,
            trackPerformanceId: trackPerformances[0]._id,
            startTime: 0,
            partialsCount: 8,
            trackLengthInChunks: 37
          },
          {
            _id: tracks[1]._id,
            chunkFileName: tracks[1].chunkFileName,
            name: 'test track',
            partialFile: {
              fileName: tracks[1].partialFile.fileName,
              origName: tracks[1].partialFile.origName
            },
            ttsFiles: [
              {
                fileName: tracks[1].ttsFiles[0].fileName,
                lang: tracks[1].ttsFiles[0].lang,
                origName: tracks[1].ttsFiles[0].origName,
                voice: tracks[1].ttsFiles[0].voice
              }
            ],
            mode: 'choir',
            waveform: 'sine',
            ttsRate: 1,
            creator: mockUser.id.toString(),
            isPublic: true,
            sortOrder: 2,
            trackPerformanceId: trackPerformances[1]._id,
            notes: 'test notes',
            startTime: 0,
            partialsCount: 8,
            trackLengthInChunks: 37
          }
        ]
      }
    })

    // Delete one of the tracks
    await agent.post(`/api/track/delete/${tracks[0]._id}`).send()

    // Check if the track is no longer in response
    const res2 = await agent.get(`/api/performance/${performanceId}/with-tracks`).expect(200)
    expect(res2.body.performance.tracks.length).toBe(1)
  })

  describe('linked tracks the account cannot see', () => {
    it("shows another account's public track and hides it once its owner makes it private", async () => {
      const performanceId = await createTestPerformance(false)
      const track = await Track.create({
        name: 'theirs',
        mode: 'choir',
        waveform: 'sine',
        creator: generateMockId(),
        isPublic: true
      })
      const link = await TrackPerformance.create({
        track: track._id,
        performance: performanceId,
        sortOrder: 1,
        startTime: 7
      })

      const before = await agent.get(`/api/performance/${performanceId}/with-tracks`).expect(200)
      expect(before.body.performance.tracks).toEqual([
        expect.objectContaining({
          _id: track._id.toString(),
          name: 'theirs',
          trackPerformanceId: link._id.toString(),
          sortOrder: 1,
          startTime: 7
        })
      ])

      const storedTrack = await Track.findById(track._id)
      storedTrack!.isPublic = false
      await storedTrack!.save()

      const after = await agent.get(`/api/performance/${performanceId}/with-tracks`).expect(200)
      expect(after.body.performance.tracks).toEqual([
        {
          hidden: true,
          trackPerformanceId: link._id.toString(),
          sortOrder: 1,
          startTime: 7
        }
      ])
    })
  })

  it('should return error response if fetching performance fails', async () => {
    const findOne = vi.spyOn(SadissPerformance, 'findOne').mockImplementationOnce(() => {
      throw new Error('Server error')
    })

    const mockId = generateMockId()

    const res = await agent.get(`/api/performance/${mockId}`).expect(500)
    expect(res.body).toEqual({ message: 'An unexpected error occurred.' })
    expect(findOne).toHaveBeenCalledWith(expect.objectContaining({ _id: mockId }))
  })

  describe('whose performance it is', () => {
    const someoneElsesPerformance = (isPublic: boolean) =>
      SadissPerformance.create({ name: 'not mine', creator: generateMockId(), isPublic })

    it('answers for a private performance of ones own', async () => {
      const performanceId = await createTestPerformance(false)

      const res = await agent.get(`/api/performance/${performanceId}/with-tracks`).expect(200)

      expect(res.body.performance.name).toBe('test performance')
    })

    it("answers for someone else's public performance", async () => {
      const { _id } = await someoneElsesPerformance(true)

      const res = await agent.get(`/api/performance/${_id}/with-tracks`).expect(200)

      expect(res.body.performance.name).toBe('not mine')
    })

    it("answers 404 for someone else's private performance, as if it did not exist", async () => {
      const { _id } = await someoneElsesPerformance(false)

      const res = await agent.get(`/api/performance/${_id}/with-tracks`)

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ message: 'Performance not found.' })
    })
  })
})
