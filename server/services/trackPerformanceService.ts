import { InvalidInputError } from '../errors'
import { HydratedTrackPerformanceDocument, TrackDocument } from '../types'

/** Sets where in its track a track performance starts, in chunks, and saves it. */
export async function setStartTime(trackPerformance: HydratedTrackPerformanceDocument, startTime: number) {
  if (startTime < 0) {
    throw new InvalidInputError('startTime cannot be less than 0')
  }

  const { track } = await trackPerformance.populate<{ track: TrackDocument }>('track')

  if (track.trackLengthInChunks < startTime) {
    throw new InvalidInputError('startTime cannot be greater than track length')
  }

  trackPerformance.startTime = startTime
  await trackPerformance.save()

  return trackPerformance
}
