import { NextFunction, Request, Response } from 'express'
import { TrackPerformance } from '../models/trackPerformance'
import { softDelete } from '../models/softDelete'
import { setStartTime } from '../services/trackPerformanceService'
import { isPlaying } from '../services/playbackService'
import { performanceToChange, trackPerformanceToChange, tracksToSee } from '../services/access'
import { requireObjectId } from '../lib/objectId'
import { ConflictError, InvalidInputError } from '../errors'

export const addTracksToPerformance = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { trackIds, performanceId } = req.body

    const performance = await performanceToChange(performanceId, req.user!._id)
    await tracksToSee(trackIds, req.user!._id)

    const trackPerformancesCount = await TrackPerformance.countDocuments({ performance: performance._id })
    let sortOrder = trackPerformancesCount + 1
    const startTime = 0

    const trackPerformances = trackIds.map((trackId: string) => ({
      track: trackId,
      performance: performance._id,
      sortOrder: sortOrder++,
      startTime
    }))

    const insertedDocuments = await TrackPerformance.insertMany(trackPerformances)
    const sanitizedDocuments = insertedDocuments.map((doc) => {
      const { createdAt, updatedAt, __v, ...rest } = doc.toObject()
      return rest
    })
    res.status(201).send({ trackPerformances: sanitizedDocuments })
  } catch (error) {
    next(error)
  }
}

/** A sortOrder is a whole number from 1 up. */
const isSortOrder = (value: unknown): value is number => Number.isInteger(value) && Number(value) >= 1

export const updateTrackPerformanceOrder = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { trackPerformances }: { trackPerformances: unknown } = req.body

    if (!Array.isArray(trackPerformances)) {
      throw new InvalidInputError('Please provide the list of track performances to reorder.')
    }

    // The whole list is read and checked before anything is written, so a
    // request with one entry that is invalid or may not be changed changes nothing.
    const entries = trackPerformances.map((entry: { trackPerformanceId?: unknown; sortOrder?: unknown } | null) => {
      const sortOrder = entry?.sortOrder
      if (!isSortOrder(sortOrder)) {
        throw new InvalidInputError('Each sortOrder must be a whole number from 1 up.')
      }
      return { trackPerformanceId: requireObjectId(entry?.trackPerformanceId, 'trackPerformanceId'), sortOrder }
    })

    const changes = []
    for (const { trackPerformanceId, sortOrder } of entries) {
      changes.push({ trackPerformance: await trackPerformanceToChange(trackPerformanceId, req.user!._id), sortOrder })
    }

    for (const { trackPerformance, sortOrder } of changes) {
      trackPerformance.sortOrder = sortOrder
      await trackPerformance.save()
    }

    res.status(200).send({ message: 'Track performance order updated' })
  } catch (error) {
    next(error)
  }
}

export const deleteTrackFromPerformance = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const trackPerformance = await trackPerformanceToChange(req.body.trackPerformanceId, req.user!._id)

    // Removing the track that plays would leave the performance playing a track
    // the admin no longer lists, with nothing to stop it from.
    if (isPlaying(String(trackPerformance.performance), String(trackPerformance.track))) {
      throw new ConflictError('Stop playback before removing this track.')
    }

    await softDelete(trackPerformance, req.user!._id)

    res.status(200).send({ message: 'Track performance deleted' })
  } catch (error) {
    next(error)
  }
}

export const updateStartTime = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { trackPerformanceId, startTime } = req.body

    const trackPerformance = await trackPerformanceToChange(trackPerformanceId, req.user!._id)

    // Note: a plain falsiness check would reject 0, which is the value that
    // clears a start time. Negative values are rejected by setStartTime.
    if (!Number.isInteger(startTime)) {
      throw new InvalidInputError('Please provide a valid startTime')
    }

    res.status(200).send({ message: 'Start time updated', trackPerformance: await setStartTime(trackPerformance, startTime) })
  } catch (error) {
    next(error)
  }
}
