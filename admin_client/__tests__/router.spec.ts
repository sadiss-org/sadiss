import { beforeEach, describe, expect, it, vi } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { getTracks } from "../src/api/trackService"
import { getPerformances } from "../src/api/performanceService"
import { isUserLoggedIn } from "../src/api/authService"
import router from "../src/router"
import { SadissPerformance, Track } from "../src/types"

vi.mock("../src/api/authService", async importOriginal => ({
  ...(await importOriginal<typeof import("../src/api/authService")>()),
  isUserLoggedIn: vi.fn(),
}))

vi.mock("../src/api/trackService", async importOriginal => ({
  ...(await importOriginal<typeof import("../src/api/trackService")>()),
  getTracks: vi.fn(),
}))

vi.mock("../src/api/performanceService", async importOriginal => ({
  ...(await importOriginal<typeof import("../src/api/performanceService")>()),
  getPerformances: vi.fn(),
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

const othersPerformance: SadissPerformance = {
  _id: "performance-1",
  name: "Someone else's performance",
  creator: { _id: "user-other", username: "other" },
  isPublic: true,
  tracks: [],
  trackCount: 0,
}

const ownPerformance: SadissPerformance = {
  ...othersPerformance,
  _id: "performance-2",
  name: "My performance",
  creator: { _id: "user-me", username: "me" },
}

describe("navigating to a track's edit form", () => {
  beforeEach(async () => {
    setActivePinia(createPinia())
    vi.mocked(isUserLoggedIn).mockResolvedValue("user-me")
    vi.mocked(getTracks).mockResolvedValue([othersTrack, ownTrack])
    vi.mocked(getPerformances).mockResolvedValue([
      othersPerformance,
      ownPerformance,
    ])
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

describe("navigating to a track's read-only page", () => {
  beforeEach(async () => {
    setActivePinia(createPinia())
    vi.mocked(isUserLoggedIn).mockResolvedValue("user-me")
    vi.mocked(getTracks).mockResolvedValue([othersTrack, ownTrack])
    await router.push("/")
  })

  it("opens a track someone else created", async () => {
    await router.push("/tracks/track-1")

    expect(router.currentRoute.value.name).toBe("ViewTrack")
  })

  it("sends a track that is not among the loaded tracks to the track list", async () => {
    await router.push("/tracks/unknown")

    expect(router.currentRoute.value.name).toBe("Tracks")
  })
})

describe.each([
  ["edit form", "edit", "EditPerformance"],
  ["form that adds tracks", "add-tracks", "AddTracksToPerformance"],
])("navigating to a performance's %s", (_form, path, routeName) => {
  beforeEach(async () => {
    setActivePinia(createPinia())
    vi.mocked(isUserLoggedIn).mockResolvedValue("user-me")
    vi.mocked(getPerformances).mockResolvedValue([
      othersPerformance,
      ownPerformance,
    ])
    await router.push("/")
  })

  it("shows a performance someone else created on its page", async () => {
    await router.push(`/performance/performance-1/${path}`)

    expect(router.currentRoute.value.name).toBe("PerformanceDetail")
    expect(router.currentRoute.value.params.performanceId).toBe(
      "performance-1"
    )
  })

  it("opens the form for the user's own performance", async () => {
    await router.push(`/performance/performance-2/${path}`)

    expect(router.currentRoute.value.name).toBe(routeName)
  })

  it("sends a performance that is not among the loaded performances to the list", async () => {
    await router.push(`/performance/unknown/${path}`)

    expect(router.currentRoute.value.name).toBe("Performances")
  })
})
