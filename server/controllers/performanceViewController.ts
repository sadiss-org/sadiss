import { NextFunction, Request, Response } from 'express'
import { TrackPerformance } from '../models/trackPerformance'
import { User } from '../models/user'
import { notDeleted } from '../models/softDelete'
import { performanceToSee, visibleTo } from '../services/access'

export const getPerformanceWithTracks = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const performance = await performanceToSee(req.params.id, req.user!._id)
    // The admin's owner check reads the creator's _id.
    const creator = await User.findById(performance.creator, 'username').lean()

    const trackPerformances = await TrackPerformance.find(
      { performance: performance._id, ...notDeleted },
      'track _id sortOrder startTime'
    )
      .populate({
        path: 'track',
        match: visibleTo(req.user!._id),
        select:
          'name notes mode waveform ttsRate creator isPublic partialFile ttsFiles chunkFileName partialsCount trackLengthInChunks'
      })
      .lean()

    trackPerformances.sort((a, b) => {
      const orderA = a.sortOrder
      const orderB = b.sortOrder

      // Tracks without a sortOrder value come last
      if (orderA === undefined && orderB === undefined) {
        return 0
      } else if (orderA === undefined) {
        return 1
      } else if (orderB === undefined) {
        return -1
      }

      // Sort by sortOrder in ascending order
      return orderA - orderB
    })

    const hiddenLinkIds = trackPerformances.filter((link) => !link.track).map((link) => link._id)
    const hiddenTrackIds = new Map(
      hiddenLinkIds.length
        ? (
            await TrackPerformance.find({ _id: { $in: hiddenLinkIds } }, 'track').lean()
          ).map((link) => [String(link._id), String(link.track)])
        : []
    )

    const tracks = trackPerformances.map((trackPerformance) => {
      const track = trackPerformance.track
      const trackPerformanceId = trackPerformance._id
      const sortOrder = trackPerformance.sortOrder
      const startTime = trackPerformance.startTime || 0

      // A link whose track the account cannot see stays in place as a
      // placeholder, with only the ids its row uses and no track fields.
      if (!track) {
        return {
          hidden: true,
          _id: hiddenTrackIds.get(String(trackPerformanceId)),
          trackPerformanceId
        }
      }

      return { ...track, trackPerformanceId, sortOrder, startTime }
    })

    res.json({ performance: { _id: performance._id, name: performance.name, creator, tracks } })
  } catch (error) {
    next(error)
  }
}
