import { Schema, model } from 'mongoose'
import { TrackPerformanceDocument } from '../types'
import { linkKeepsRule } from './publicPerformanceRule'

export const trackPerformanceSchema = new Schema<TrackPerformanceDocument>({
  track: {
    type: Schema.Types.ObjectId,
    ref: 'Track',
    required: true,
    validate: {
      validator(this: TrackPerformanceDocument) {
        return linkKeepsRule(this)
      }
    }
  },
  performance: { type: Schema.Types.ObjectId, ref: 'SadissPerformance', required: true },
  sortOrder: { type: Number, required: true },
  startTime: { type: Number, required: true },
  deleted: Boolean,
  deletedAt: Date,
  deletedBy: { type: Schema.Types.ObjectId, ref: 'User' }
})
trackPerformanceSchema.set('timestamps', true)

export const TrackPerformance = model<TrackPerformanceDocument>('TrackPerformance', trackPerformanceSchema)
