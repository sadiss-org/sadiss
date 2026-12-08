import { Track } from '../models/track'
import { generateMockId } from './testUtils'
import { describe, it, expect } from 'vitest'

describe('the track model', () => {
  it('reads a TTS rate stored as a string as a number', async () => {
    const { insertedId } = await Track.collection.insertOne({
      name: 'stored before the rate was a number',
      mode: 'choir',
      isPublic: true,
      creator: generateMockId(),
      ttsRate: '0.8'
    })

    const track = await Track.findById(insertedId)

    expect(track?.ttsRate).toBe(0.8)
  })
})
