import { InvalidInputError, NotFoundError } from '../errors'
import { Track, TrackPerformance } from '../models'
import { setStartTime } from '../services/trackPerformanceService'
import { createTestPerformance, createTestTrack, createTestTrackPerformance, generateMockId } from './testUtils'
import { mockUser } from './setupTests'

describe('trackPerformanceService test', () => {
  describe('setStartTime function', () => {
    it('should set the startTime of the TrackPerformance to the provided value and return the updated TrackPerformance', async () => {
      const { trackPerformances } = await createTestTrackPerformance()
      const { _id: trackPerformanceId } = trackPerformances[0]

      const startTime = 4
      const returnedUpdatedTrackPerformance = await setStartTime(
        (await TrackPerformance.findById(trackPerformanceId))!,
        startTime,
        mockUser.id
      )

      const updatedTrackPerformance = await TrackPerformance.findById(trackPerformanceId)
      expect(updatedTrackPerformance!.startTime).toBe(startTime)
      expect(returnedUpdatedTrackPerformance!.startTime).toBe(startTime)
      expect(returnedUpdatedTrackPerformance!._id.toString()).toBe(trackPerformanceId)
    })

    it('refuses a track the account cannot see as not found and does not set it', async () => {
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

      await expect(setStartTime(trackPerformance, 4, mockUser.id)).rejects.toEqual(new NotFoundError('Track not found.'))
      expect((await TrackPerformance.findById(trackPerformance._id))!.startTime).toBe(0)
    })
  })

  it('throws an InvalidInputError if the provided startTime is less than 0 and does not set it', async () => {
    const { trackPerformances } = await createTestTrackPerformance()
    const { _id: trackPerformanceId } = trackPerformances[0]

    const startTime = -1
    try {
      await setStartTime((await TrackPerformance.findById(trackPerformanceId))!, startTime, mockUser.id)
    } catch (error: any) {
      expect(error).toBeInstanceOf(InvalidInputError)
    }

    const updatedTrackPerformance = await TrackPerformance.findById(trackPerformanceId)
    expect(updatedTrackPerformance!.startTime).toBe(0)
  })

  it('throws an InvalidInputError if the provided startTime is greater than the track length and does not set it', async () => {
    const { trackPerformances } = await createTestTrackPerformance()
    const { _id: trackPerformanceId } = trackPerformances[0]

    const startTime = 1000
    try {
      await setStartTime((await TrackPerformance.findById(trackPerformanceId))!, startTime, mockUser.id)
    } catch (error: any) {
      expect(error).toBeInstanceOf(InvalidInputError)
    }

    const updatedTrackPerformance = await TrackPerformance.findById(trackPerformanceId)
    expect(updatedTrackPerformance!.startTime).toBe(0)
  })
})
