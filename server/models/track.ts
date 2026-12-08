import { Schema, model } from 'mongoose'
import { TrackDocument, TTSFileObject } from '../types'
import { trackMayTurnPrivate } from './publicPerformanceRule'

const ttsRateMessage = 'TTS rate must be a number from 0.2 to 1.5.'

export const trackSchema = new Schema<TrackDocument>({
  name: { type: String, required: [true, 'Track name is required.'] },
  chunks: String,
  chunkFileName: String,
  trackLengthInChunks: Number,
  partialsCount: Number,
  mode: { type: String, required: [true, 'Track mode is required.'] },
  notes: String,
  ttsLangs: Array<String>,
  waveform: String,
  /** How fast text is spoken, as tuned on Android, where 1 is normal speed. */
  ttsRate: {
    type: Number,
    min: [0.2, ttsRateMessage],
    max: [1.5, ttsRateMessage],
    cast: ttsRateMessage,
    set: (rate: unknown) => (typeof rate === 'number' || typeof rate === 'string' ? Math.round(Number(rate) * 10) / 10 : rate)
  },
  partialFile: Object,
  ttsFiles: Array<TTSFileObject>,
  isPublic: {
    type: Boolean,
    required: [true, 'Say whether the track is public or private.'],
    validate: { validator: trackMayTurnPrivate }
  },
  creator: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
  deleted: Boolean,
  deletedAt: Date,
  deletedBy: { type: Schema.Types.ObjectId, ref: 'User' }
})
trackSchema.set('timestamps', true)

export const Track = model<TrackDocument>('Track', trackSchema)
