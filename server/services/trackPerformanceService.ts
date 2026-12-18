import { Types } from 'mongoose'
import { InvalidInputError } from '../errors'
import { TrackPerformanceDocument } from '../types'
import { trackToSee } from './access'

/** Sets where in its track a track performance starts, in chunks, and saves it. */
export async function setStartTime(
  trackPerformance: TrackPerformanceDocument,
  startTime: number,
  userId: Types.ObjectId | string
) {
  // Visibility is checked when the request arrives, like every access rule; a
  // track turned private after this read does not undo the save below.
  const track = await trackToSee(trackPerformance.track, userId, 'trackLengthInChunks')

  if (startTime < 0) {
    throw new InvalidInputError('startTime cannot be less than 0')
  }

  if (track.trackLengthInChunks < startTime) {
    throw new InvalidInputError('startTime cannot be greater than track length')
  }

  trackPerformance.startTime = startTime
  await trackPerformance.save()

  return trackPerformance
}
