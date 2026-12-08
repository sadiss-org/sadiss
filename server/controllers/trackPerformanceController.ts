import { NextFunction, Request, Response } from 'express'
import { TrackPerformance } from '../models/trackPerformance'
import { Track } from '../models'
import { requireObjectId } from '../lib/objectId'
import { setStartTime } from '../services/trackPerformanceService'
import { performanceToChange, trackPerformanceToChange, visibleTo } from '../services/access'
import { InvalidInputError, NotFoundError } from '../errors'

export const addTracksToPerformance = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { trackIds, performanceId } = req.body

    const performance = await performanceToChange(performanceId, req.user!._id)

    if (!Array.isArray(trackIds) || !trackIds.length) {
      throw new InvalidInputError('Please provide at least one track')
    }

    // The same track may be added more than once, so each id counts once.
    const distinctTrackIds = new Set(trackIds.map((trackId: unknown) => String(requireObjectId(trackId, 'trackId'))))
    const tracks = await Track.find({ _id: { $in: [...distinctTrackIds] }, ...visibleTo(req.user!._id) })
    if (tracks.length !== distinctTrackIds.size) {
      throw new NotFoundError('One or more tracks not found')
    }

    if (performance.isPublic && tracks.some((track) => !track.isPublic)) {
      throw new InvalidInputError('Cannot add private track to public performance')
    }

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

export const updateTrackPerformanceOrder = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { trackPerformances }: { trackPerformances: unknown } = req.body

    if (!Array.isArray(trackPerformances)) {
      throw new InvalidInputError('Invalid input data')
    }

    // Every entry is checked before any is written, so a request that may not
    // change one of them changes none.
    const changes = []
    for (const { trackPerformanceId, sortOrder } of trackPerformances) {
      if (!sortOrder) {
        throw new InvalidInputError('Invalid input data')
      }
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

    // Soft delete the TrackPerformance record
    trackPerformance.deleted = true
    trackPerformance.deletedAt = new Date()
    trackPerformance.deletedBy = req.user!._id
    await trackPerformance.save()

    res.status(200).send({ message: 'Track performance deleted' })
  } catch (error) {
    next(error)
  }
}

export const updateStartTime = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { trackPerformanceId, startTime } = req.body

    await trackPerformanceToChange(trackPerformanceId, req.user!._id)

    // Note: a plain falsiness check would reject 0, which is the value that
    // clears a start time. Negative values are rejected by setStartTime.
    if (!Number.isInteger(startTime)) {
      throw new InvalidInputError('Please provide a valid startTime')
    }

    const trackPerformance = await setStartTime(trackPerformanceId, startTime)

    res.status(200).send({ message: 'Start time updated', trackPerformance })
  } catch (error) {
    next(error)
  }
}

// Currently unused?
// exports.getTracksOfPerformance = async (req: Request, res: Response) => {
//   try {
//     const { id } = req.params

//     // Check if the provided ID is valid
//     if (!id) {
//       return res.status(400).json({ error: 'Invalid input data' })
//     }

//     // Find all TrackPerformance records with the provided performanceId
//     const trackPerformances = await TrackPerformance.find({ performanceId: id })

//     // If no TrackPerformance records were found, return an error
//     if (!trackPerformances) {
//       return res.status(404).json({ error: 'No tracks found' })
//     }

//     // Get the tracks of the found TrackPerformance records
//     const tracks = trackPerformances.map((trackPerformance) => trackPerformance.track)

//     // Return the found TrackPerformance records
//     res.status(200).json({ tracks })
//   } catch (error) {
//     res.status(500).json({ error: 'Server error' })
//   }
// }
