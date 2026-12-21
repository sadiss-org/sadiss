import { Types } from 'mongoose'

export interface SadissPerformanceDocument {
  _id: Types.ObjectId
  name: string
  creator: Types.ObjectId
  isPublic: boolean
  deleted: boolean
  deletedAt: Date
  deletedBy: Types.ObjectId
  createdAt: Date
  updatedAt: Date
}
