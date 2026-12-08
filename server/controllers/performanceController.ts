import { NextFunction, Response, Request } from 'express'
import { SadissPerformance } from '../models/sadissPerformance'
import { performanceToChange, performanceToSee, visibleTo } from '../services/access'
import { User } from '../models/user'
import { TrackPerformance } from '../models'
import { notDeleted } from '../models/softDelete'
import { PERFORMANCE_PLAYING, removeWithLinks } from '../services/removal'

// Get all performances that are public or owned by the user
export const getPerformances = async (req: Request, res: Response, next: NextFunction) => {
  interface PerformanceWithTrackCount {
    _id: string
    name: string
    creator: {
      _id: string
      username: string
    }
    isPublic: boolean
    trackCount?: number
  }

  try {
    const performances = await SadissPerformance.find(visibleTo(req.user!._id), '_id name creator isPublic')
      .populate('creator', 'username')
      .lean<PerformanceWithTrackCount[]>()

    // Get track counts using MongoDB aggregation pipeline
    const performanceIds = performances.map((performance) => performance._id)

    const trackCounts = await TrackPerformance.aggregate([
      {
        $match: { performance: { $in: performanceIds }, ...notDeleted }
      },
      {
        $group: {
          _id: '$performance',
          count: { $sum: 1 }
        }
      }
    ])

    // Map track counts back to performances
    const trackCountMap = trackCounts.reduce((acc, curr) => {
      acc[curr._id] = curr.count
      return acc
    }, {} as Record<string, number>)

    // Attach the track count to the corresponding performance
    for (const performance of performances) {
      performance.trackCount = trackCountMap[performance._id] || 0
    }

    res.json({ performances })
  } catch (error) {
    next(error)
  }
}

// Get performances owned by requesting user
export const getOwnPerformances = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const performances = await SadissPerformance.find(
      { creator: req.user!._id, ...notDeleted },
      '_id name creator isPublic'
    ).populate('creator', 'username')

    res.json({ performances })
  } catch (error) {
    next(error)
  }
}

export const getPerformance = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const performance = await performanceToSee(req.params.id, req.user!._id)
    const user = await User.findById(performance.creator, 'username').lean()

    res.json({
      performance: {
        _id: performance._id,
        name: performance.name,
        username: user?.username,
        isPublic: performance.isPublic
      }
    })
  } catch (error) {
    next(error)
  }
}

export const createPerformance = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { name, isPublic } = req.body

    // The performance model refuses a missing name.
    const performance = await new SadissPerformance({ name, isPublic: !!isPublic, creator: req.user!._id }).save()

    res.status(201).json(performance)
  } catch (error) {
    next(error)
  }
}

export const deletePerformance = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const performance = await performanceToChange(req.params.id, req.user!._id)

    await removeWithLinks({
      links: { performance: performance._id },
      record: performance,
      userId: req.user!._id,
      refusal: PERFORMANCE_PLAYING
    })

    res.status(200).json({ message: 'Performance deleted' })
  } catch (error) {
    next(error)
  }
}

export const editPerformance = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const performance = await performanceToChange(req.params.id, req.user!._id)

    const { name, isPublic } = req.body

    if (name) {
      performance.name = name
    }

    if (isPublic !== undefined) {
      performance.isPublic = isPublic
    }

    await performance.save()

    res.status(200).json({ message: 'Performance updated' })
  } catch (error) {
    next(error)
  }
}
