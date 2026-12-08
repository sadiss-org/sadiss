import { beforeEach, describe, expect, it, vi } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { getTracks } from "../src/api/trackService"
import { isUserLoggedIn } from "../src/api/authService"
import router from "../src/router"
import { Track } from "../src/types"

vi.mock("../src/api/authService", async importOriginal => ({
  ...(await importOriginal<typeof import("../src/api/authService")>()),
  isUserLoggedIn: vi.fn(),
}))

vi.mock("../src/api/trackService", async importOriginal => ({
  ...(await importOriginal<typeof import("../src/api/trackService")>()),
  getTracks: vi.fn(),
}))

const othersTrack: Track = {
  _id: "track-1",
  name: "Someone else's track",
  isPublic: true,
  mode: "choir",
  waveform: "sine",
  creator: { _id: "user-other", username: "other" },
  trackPerformanceId: "tp-1",
  sortOrder: 1,
  startTime: 0,
  trackLengthInChunks: 120,
  partialsCount: 2,
}

const ownTrack: Track = {
  ...othersTrack,
  _id: "track-2",
  name: "My track",
  creator: { _id: "user-me", username: "me" },
}

describe("navigating to a track's edit form", () => {
  beforeEach(async () => {
    setActivePinia(createPinia())
    vi.mocked(isUserLoggedIn).mockResolvedValue("user-me")
    vi.mocked(getTracks).mockResolvedValue([othersTrack, ownTrack])
    await router.push("/")
  })

  it("opens a track someone else created read-only", async () => {
    await router.push("/tracks/track-1/edit")

    expect(router.currentRoute.value.name).toBe("ViewTrack")
    expect(router.currentRoute.value.params.trackId).toBe("track-1")
  })

  it("opens the form for the user's own track", async () => {
    await router.push("/tracks/track-2/edit")

    expect(router.currentRoute.value.name).toBe("EditTrack")
  })

  it("sends a track that is not among the loaded tracks to the track list", async () => {
    await router.push("/tracks/unknown/edit")

    expect(router.currentRoute.value.name).toBe("Tracks")
  })
})
