import { InvalidInputError } from '../errors'
import { TrackPerformance } from '../models'
import { setStartTime } from '../services/trackPerformanceService'
import { createTestPerformance, createTestTrack, createTestTrackPerformance } from './testUtils'

describe('trackPerformanceService test', () => {
  describe('setStartTime function', () => {
    it('should set the startTime of the TrackPerformance to the provided value and return the updated TrackPerformance', async () => {
      const { trackPerformances } = await createTestTrackPerformance()
      const { _id: trackPerformanceId } = trackPerformances[0]

      const startTime = 4
      const returnedUpdatedTrackPerformance = await setStartTime(
        (await TrackPerformance.findById(trackPerformanceId))!,
        startTime
      )

      const updatedTrackPerformance = await TrackPerformance.findById(trackPerformanceId)
      expect(updatedTrackPerformance!.startTime).toBe(startTime)
      expect(returnedUpdatedTrackPerformance!.startTime).toBe(startTime)
      expect(returnedUpdatedTrackPerformance!._id.toString()).toBe(trackPerformanceId)
    })
  })

  it('throws an InvalidInputError if the provided startTime is less than 0 and does not set it', async () => {
    const { trackPerformances } = await createTestTrackPerformance()
    const { _id: trackPerformanceId } = trackPerformances[0]

    const startTime = -1
    try {
      await setStartTime((await TrackPerformance.findById(trackPerformanceId))!, startTime)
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
      await setStartTime((await TrackPerformance.findById(trackPerformanceId))!, startTime)
    } catch (error: any) {
      expect(error).toBeInstanceOf(InvalidInputError)
    }

    const updatedTrackPerformance = await TrackPerformance.findById(trackPerformanceId)
    expect(updatedTrackPerformance!.startTime).toBe(0)
  })
})
