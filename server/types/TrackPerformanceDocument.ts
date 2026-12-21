import { Types } from 'mongoose'

export interface TrackPerformanceDocument {
  _id: Types.ObjectId
  track: Types.ObjectId
  performance: Types.ObjectId
  sortOrder: number
  startTime: number
  deleted: boolean
  deletedAt: Date
  deletedBy: Types.ObjectId
  createdAt: Date
  updatedAt: Date
}
