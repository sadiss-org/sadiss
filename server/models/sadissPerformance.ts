import { Schema, model } from 'mongoose'
import { SadissPerformanceDocument } from '../types'
import { performanceMayTurnPublic } from './publicPerformanceRule'

export const sadissPerformanceSchema = new Schema<SadissPerformanceDocument>({
  name: { type: String, required: [true, 'Performance name is required.'] },
  creator: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
  isPublic: {
    type: Boolean,
    required: [true, 'Say whether the performance is public or private.'],
    validate: { validator: performanceMayTurnPublic }
  },
  deleted: Boolean,
  deletedAt: Date,
  deletedBy: { type: Schema.Types.ObjectId, ref: 'User' }
})
sadissPerformanceSchema.set('timestamps', true)

export const SadissPerformance = model<SadissPerformanceDocument>('SadissPerformance', sadissPerformanceSchema)
