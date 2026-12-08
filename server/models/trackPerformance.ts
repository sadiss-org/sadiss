import { Schema, model } from 'mongoose'
import { TrackPerformanceDocument } from '../types'
import { linkKeepsRule, linksKeepRule } from './publicPerformanceRule'

export const trackPerformanceSchema = new Schema<TrackPerformanceDocument>({
  track: {
    type: Schema.Types.ObjectId,
    ref: 'Track',
    required: [true, 'A track is required.'],
    validate: { validator: linkKeepsRule }
  },
  performance: { type: Schema.Types.ObjectId, ref: 'SadissPerformance', required: [true, 'A performance is required.'] },
  sortOrder: { type: Number, required: [true, 'A place in the running order is required.'] },
  startTime: { type: Number, required: [true, 'A start time is required.'] },
  deleted: Boolean,
  deletedAt: Date,
  deletedBy: { type: Schema.Types.ObjectId, ref: 'User' }
})
trackPerformanceSchema.set('timestamps', true)
trackPerformanceSchema.pre('insertMany', linksKeepRule)

export const TrackPerformance = model<TrackPerformanceDocument>('TrackPerformance', trackPerformanceSchema)
