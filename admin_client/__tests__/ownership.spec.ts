import { beforeEach, describe, expect, it } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { SadissPerformance, Track } from "../src/types"
import { useUserStore } from "../src/stores/useUserStore"
import {
  editPerformanceRedirect,
  editTrackRedirect,
  isOwnedByMe,
  isOwner,
  viewTrackRedirect,
} from "../src/utils/ownership"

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

const buildPerformance = (creatorId: string): SadissPerformance => ({
  _id: "performance-1",
  name: "Test Performance",
  creator: { _id: creatorId, username: "creator" },
  isPublic: true,
  tracks: [],
  trackCount: 0,
})

const logInAs = (userId: string | null) => {
  useUserStore().loggedInUserId = userId
}

beforeEach(() => {
  setActivePinia(createPinia())
})

describe("who owns a record", () => {
  it("is the user who created it", () => {
    expect(isOwner(buildTrack("user-1"), "user-1")).toBe(true)
  })

  it("is not another user", () => {
    expect(isOwner(buildTrack("user-1"), "user-2")).toBe(false)
  })

  it("is nobody when no one is logged in", () => {
    expect(isOwner(buildTrack("user-1"), null)).toBe(false)
  })
})

describe("whether the logged-in user owns a record", () => {
  it("is true for a track they created", () => {
    logInAs("user-1")
    expect(isOwnedByMe(buildTrack("user-1"))).toBe(true)
  })

  it("is true for a performance they created", () => {
    logInAs("user-1")
    expect(isOwnedByMe(buildPerformance("user-1"))).toBe(true)
  })

  it("is false for someone else's record", () => {
    logInAs("user-2")
    expect(isOwnedByMe(buildTrack("user-1"))).toBe(false)
  })

  it("is false when no one is logged in", () => {
    logInAs(null)
    expect(isOwnedByMe(buildPerformance("user-1"))).toBe(false)
  })
})

describe("opening a track's read-only page", () => {
  it("lets anyone see a loaded track", () => {
    logInAs("user-2")
    expect(viewTrackRedirect(buildTrack("user-1"))).toBeUndefined()
  })

  it("sends a track missing from the loaded tracks to the track list", () => {
    expect(viewTrackRedirect(undefined)).toEqual({ name: "Tracks" })
  })
})

describe("opening a track's edit form", () => {
  it("lets the creator in", () => {
    logInAs("user-1")
    expect(editTrackRedirect(buildTrack("user-1"))).toBeUndefined()
  })

  it("shows someone else's track read-only", () => {
    logInAs("user-2")
    expect(editTrackRedirect(buildTrack("user-1"))).toEqual({
      name: "ViewTrack",
      params: { trackId: "track-1" },
    })
  })

  it("sends a track missing from the loaded tracks to the track list", () => {
    logInAs("user-1")
    expect(editTrackRedirect(undefined)).toEqual({ name: "Tracks" })
  })
})

describe("opening a form that changes a performance", () => {
  it("lets the creator in", () => {
    logInAs("user-1")
    expect(editPerformanceRedirect(buildPerformance("user-1"))).toBeUndefined()
  })

  it("shows someone else's performance on its page", () => {
    logInAs("user-2")
    expect(editPerformanceRedirect(buildPerformance("user-1"))).toEqual({
      name: "PerformanceDetail",
      params: { performanceId: "performance-1" },
    })
  })

  it("sends a performance missing from the loaded performances to the list", () => {
    logInAs("user-1")
    expect(editPerformanceRedirect(undefined)).toEqual({
      name: "Performances",
    })
  })
})
