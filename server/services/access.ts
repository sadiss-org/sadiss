/**
 * Who may see and who may change a track or a performance. Both carry a
 * creator and a public flag and are deleted softly, so one rule serves both:
 *
 * - an account may see its own records and every public one, unless deleted;
 * - it may change a record it may see only if it created it.
 *
 * The helpers below load a record for a route and fail the way the error
 * handler answers: a record the account may not see is not found (404), the
 * same as one that does not exist, so a refusal never tells anyone that a
 * private record exists; one it may see but not change is forbidden (403).
 */

import { Types } from 'mongoose'
import { SadissPerformance, Track, TrackPerformance } from '../models'
import { ForbiddenError, NotFoundError } from '../errors'
import { requireObjectId } from '../lib/objectId'
import { notDeleted } from '../models/softDelete'

type UserId = Types.ObjectId | string

/** The tracks or performances an account may see, as a query filter. */
export const visibleTo = (userId: UserId) => ({
  $or: [{ isPublic: true }, { creator: userId }],
  ...notDeleted
})

/** Whether an account may change a record it may see: only its creator may. */
const mayChange = (userId: UserId, record: { creator: Types.ObjectId }) => record.creator.toString() === userId.toString()

/** The performance `id` names, if the account may see it. */
export const performanceToSee = async (id: unknown, userId: UserId) => {
  const performance = await SadissPerformance.findOne({ _id: requireObjectId(id, 'performanceId'), ...visibleTo(userId) })
  if (!performance) {
    throw new NotFoundError('Performance not found.')
  }
  return performance
}

/** The performance `id` names, if the account may change it. */
export const performanceToChange = async (id: unknown, userId: UserId) => {
  const performance = await performanceToSee(id, userId)
  if (!mayChange(userId, performance)) {
    throw new ForbiddenError('Only its creator may change this performance.')
  }
  return performance
}

/** The track `id` names, if the account may see it, with only `fields` when given. */
export const trackToSee = async (id: unknown, userId: UserId, fields?: string) => {
  const track = await Track.findOne({ _id: requireObjectId(id, 'trackId'), ...visibleTo(userId) }, fields)
  if (!track) {
    throw new NotFoundError('Track not found.')
  }
  return track
}

/** Fails with NotFoundError unless the account may see every track `trackIds` names. */
export const requireTracksToSee = async (trackIds: Types.ObjectId[], userId: UserId) => {
  const distinctTrackIds = new Set(trackIds.map(String))
  if ((await Track.countDocuments({ _id: { $in: [...distinctTrackIds] }, ...visibleTo(userId) })) !== distinctTrackIds.size) {
    throw new NotFoundError('One or more tracks not found')
  }
}

/** The track `id` names, if the account may change it. */
export const trackToChange = async (id: unknown, userId: UserId) => {
  const track = await trackToSee(id, userId)
  if (!mayChange(userId, track)) {
    throw new ForbiddenError('Only its creator may change this track.')
  }
  return track
}

/** The track performance `id` names, if the account may change the performance it belongs to. */
export const trackPerformanceToChange = async (id: unknown, userId: UserId) => {
  const trackPerformance = await TrackPerformance.findOne({ _id: requireObjectId(id, 'trackPerformanceId'), ...notDeleted })
  if (!trackPerformance) {
    throw new NotFoundError('Track performance not found.')
  }
  await performanceToChange(trackPerformance.performance, userId)
  return trackPerformance
}

/**
 * What playing `trackId` in `performanceId` needs, if the account may: the
 * account may change the performance, may see the track, and the track is
 * still in the performance (its place there is not removed).
 */
export const trackToPlay = async (trackId: unknown, performanceId: unknown, userId: UserId) => {
  const track = requireObjectId(trackId, 'trackId')
  const performance = await performanceToChange(performanceId, userId)

  const trackPerformance = await TrackPerformance.findOne({ track, performance: performance._id, ...notDeleted })
  const playable = trackPerformance && (await Track.findOne({ _id: track, ...visibleTo(userId) }))
  if (!trackPerformance || !playable) {
    throw new NotFoundError('Track not found in this performance.')
  }
  return { performance, track: playable, trackPerformance }
}
