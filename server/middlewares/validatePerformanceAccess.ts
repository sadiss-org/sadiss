import { Request, Response, NextFunction } from 'express'
import { SadissPerformance, mayChange } from '../models/sadissPerformance'
import { TrackPerformance } from '../models/trackPerformance'
import { Types } from 'mongoose'
import { objectIdFrom } from '../lib/objectId'

/**
 * The performances a request would change, read from its body. Empty-handed
 * (`undefined`) when the body does not name them in a form that can be checked.
 */
type PerformancesNamedBy = (body: Request['body']) => Promise<(Types.ObjectId | string)[] | undefined>

/**
 * Lets a request through only when the logged-in account may change every
 * performance it names (see `mayChange`). Answers 400 when the body names none
 * it can read, 404 when a named performance does not exist, 401 when one is not
 * the account's to change.
 */
const allowWhenCallerMayChange =
  (performancesNamedBy: PerformancesNamedBy) => async (req: Request, res: Response, next: NextFunction) => {
    try {
      const named = await performancesNamedBy(req.body)

      if (!named) {
        return res.status(400).json({ error: 'Invalid input data' })
      }

      const performanceIds = [...new Set(named.map(String))]
      const performances = await SadissPerformance.find({ _id: { $in: performanceIds } }, 'creator').lean()

      if (performances.length !== performanceIds.length) {
        return res.status(404).json({ error: 'Performance not found' })
      }

      if (!performances.every((performance) => mayChange(req.user!._id, performance))) {
        return res.status(401).json({ error: 'Unauthorized' })
      }

      next()
    } catch (error) {
      console.error(error)
      res.status(500).json({ error: 'Server error' })
    }
  }

/**
 * The performances the given track performances belong to. Ids that match no
 * track performance name no performance: the route answers for those itself,
 * and a request that names only those changes nothing.
 */
const performancesOf = async (trackPerformanceIds: unknown[]) => {
  if (!trackPerformanceIds.every((id) => objectIdFrom(id))) {
    return undefined
  }

  return TrackPerformance.distinct('performance', { _id: { $in: trackPerformanceIds } })
}

/** For a body that names the performance as `performanceId`. */
export const validatePerformanceAccess = allowWhenCallerMayChange(async (body) =>
  objectIdFrom(body.performanceId) ? [String(body.performanceId)] : undefined
)

/** For a body that names one track performance as `trackPerformanceId`. */
export const validateTrackPerformanceAccess = allowWhenCallerMayChange((body) => performancesOf([body.trackPerformanceId]))

/** For a body that lists track performances as `trackPerformances: [{ trackPerformanceId }]`. */
export const validateTrackPerformancesAccess = allowWhenCallerMayChange(async (body) =>
  Array.isArray(body.trackPerformances)
    ? performancesOf(body.trackPerformances.map((entry: { trackPerformanceId?: unknown } | null) => entry?.trackPerformanceId))
    : undefined
)
