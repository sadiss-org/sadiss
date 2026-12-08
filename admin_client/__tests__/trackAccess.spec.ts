import { describe, expect, it } from "vitest"
import { Track } from "../src/types"
import { editTrackRedirect, isTrackOwner } from "../src/utils/trackAccess"

const buildTrack = (creatorId: string): Track => ({
  _id: "track-1",
  name: "Test Track",
  isPublic: true,
  mode: "choir",
  waveform: "sine",
  creator: { _id: creatorId, username: "creator" },
  trackPerformanceId: "tp-1",
  sortOrder: 1,
  startTime: 0,
  trackLengthInChunks: 120,
  partialsCount: 2,
})

describe("who owns a track", () => {
  it("is the user who created it", () => {
    expect(isTrackOwner(buildTrack("user-1"), "user-1")).toBe(true)
  })

  it("is not another user", () => {
    expect(isTrackOwner(buildTrack("user-1"), "user-2")).toBe(false)
  })

  it("is nobody when no one is logged in", () => {
    expect(isTrackOwner(buildTrack("user-1"), null)).toBe(false)
  })
})

describe("opening a track's edit form", () => {
  it("lets the creator in", () => {
    expect(editTrackRedirect(buildTrack("user-1"), "user-1")).toBeUndefined()
  })

  it("shows someone else's track read-only", () => {
    expect(editTrackRedirect(buildTrack("user-1"), "user-2")).toEqual({
      name: "ViewTrack",
      params: { trackId: "track-1" },
    })
  })

  it("sends a track missing from the loaded tracks to the track list", () => {
    expect(editTrackRedirect(undefined, "user-1")).toEqual({ name: "Tracks" })
  })
})
