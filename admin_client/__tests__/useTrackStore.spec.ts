import { beforeEach, describe, expect, it, vi } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { getTracks } from "../src/api/trackService"
import { useTrackStore } from "../src/stores/useTrackStore"
import { useUserStore } from "../src/stores/useUserStore"
import { Track } from "../src/types"

vi.mock("../src/api/trackService", async importOriginal => ({
  ...(await importOriginal<typeof import("../src/api/trackService")>()),
  getTracks: vi.fn(),
}))

const buildTrack = (id: string, creatorId: string): Track => ({
  _id: id,
  name: id,
  isPublic: true,
  mode: "choir",
  waveform: "sine",
  creator: { _id: creatorId, username: creatorId },
  trackPerformanceId: "tp-1",
  sortOrder: 1,
  startTime: 0,
  trackLengthInChunks: 120,
  partialsCount: 2,
})

describe("the my tracks filter", () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it("keeps only the tracks the logged-in user created", async () => {
    vi.mocked(getTracks).mockResolvedValue([
      buildTrack("mine", "user-me"),
      buildTrack("theirs", "user-other"),
    ])
    useUserStore().loggedInUserId = "user-me"
    const trackStore = useTrackStore()
    await trackStore.loadTracks()

    trackStore.filterMyTracks()

    expect(trackStore.tracks.map(track => track._id)).toEqual(["mine"])
  })
})
