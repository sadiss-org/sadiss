import { describe, it, expect } from 'vitest'
import { agent, mockUser } from './setupTests'
import { createTestTrackPerformance } from './testUtils'

// The admin shows the controls that change a track or performance only to its
// creator, by comparing the logged-in user's id with `creator._id`. Every
// response it reads for that check has to carry the creator's id.
describe("the creator's id in responses the admin checks ownership on", () => {
  it('is on every track in the track list', async () => {
    await createTestTrackPerformance()

    const res = await agent.get('/api/tracks').expect(200)

    expect(res.body.tracks[0].creator._id).toBe(mockUser.id.toString())
  })

  it('is on every performance in the performance list', async () => {
    await createTestTrackPerformance()

    const res = await agent.get('/api/performances').expect(200)

    expect(res.body.performances[0].creator._id).toBe(mockUser.id.toString())
  })

  it('is on a performance fetched with its tracks', async () => {
    const { performanceId } = await createTestTrackPerformance()

    const res = await agent.get(`/api/performance/${performanceId}/with-tracks`).expect(200)

    expect(res.body.performance.creator._id).toBe(mockUser.id.toString())
  })
})
