import { flushPromises, mount } from "@vue/test-utils"
import { createPinia, setActivePinia } from "pinia"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import i18n from "../src/i18n.config"
import TrackList from "../src/components/TrackList.vue"
import PerformancesView from "../src/views/PerformancesView.vue"
import ModalSetStartTime from "../src/components/modals/ModalSetStartTime.vue"
import { deleteTrack, getPerformances, setStartTime } from "../src/api"
import { deletePerformance } from "../src/api/performanceService"
import { useTrackStore } from "../src/stores/useTrackStore"
import { useUserStore } from "../src/stores/useUserStore"
import { serverAnswer } from "./serverRefusal"

vi.mock("../src/api", () => ({
  deleteTrack: vi.fn(),
  downloadTrack: vi.fn(),
  getTracks: vi.fn(),
  getPerformances: vi.fn(),
  setStartTime: vi.fn(),
}))
vi.mock("../src/api/performanceService", () => ({ deletePerformance: vi.fn() }))

const trackPlaying = "A performance is playing this track. Try again once it has stopped."
const performancePlaying = "This performance is playing. Stop playback before deleting it."
const owner = { _id: "user-1", username: "tester" }

// A link that renders what it holds, so the buttons inside a row exist.
const RouterLink = { template: "<a><slot /></a>" }

const track = {
  _id: "track-1",
  name: "Test Track",
  isPublic: true,
  mode: "choir" as const,
  waveform: "sine" as const,
  creator: owner,
  trackPerformanceId: "tp-1",
  sortOrder: 1,
  startTime: 0,
  trackLengthInChunks: 120,
  partialsCount: 2,
}

let alert: ReturnType<typeof vi.fn>

beforeEach(() => {
  setActivePinia(createPinia())
  useUserStore().loggedInUserId = owner._id
  vi.stubGlobal("confirm", () => true)
  alert = vi.fn()
  vi.stubGlobal("alert", alert)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe("deleting a track the server refuses to delete", () => {
  it("tells the user why and keeps the track in the list", async () => {
    useTrackStore().tracks = [track]
    vi.mocked(deleteTrack).mockRejectedValue(serverAnswer(409, { message: trackPlaying }))
    const list = mount(TrackList, {
      props: { noOptions: true },
      global: { plugins: [i18n], stubs: { RouterLink } },
    })

    await list.find(`button[title="${i18n.global.t("delete_track")}"]`).trigger("click")
    await flushPromises()

    expect(alert).toHaveBeenCalledWith(trackPlaying)
    expect(list.text()).toContain("Test Track")
  })
})

describe("deleting a performance the server refuses to delete", () => {
  it("tells the user why and keeps the performance in the list", async () => {
    vi.mocked(getPerformances).mockResolvedValue([
      { _id: "performance-1", name: "Test Performance", creator: owner, isPublic: false, trackCount: 1, tracks: [] },
    ])
    vi.mocked(deletePerformance).mockRejectedValue(serverAnswer(409, { message: performancePlaying }))
    const view = mount(PerformancesView, { global: { plugins: [i18n], stubs: { RouterLink, ActionButtonLink: true } } })
    await flushPromises()

    await view.find(".list-entry button").trigger("click")
    await flushPromises()

    expect(alert).toHaveBeenCalledWith(performancePlaying)
    expect(view.text()).toContain("Test Performance")
  })
})

describe("setting a start time the server refuses", () => {
  // The modal's frame is not what is under test; its content is.
  const VueFinalModal = { template: "<div><slot /></div>" }

  const failedSave = async (answer: unknown) => {
    vi.mocked(setStartTime).mockRejectedValue(answer)
    const modal = mount(ModalSetStartTime, {
      props: { trackperformanceId: "tp-1" },
      global: { plugins: [i18n], stubs: { VueFinalModal } },
    })
    await modal.find("input").setValue("01.02")
    await modal.find("button").trigger("click")
    await flushPromises()
    return modal.find(".error").text()
  }

  it("shows the server's reason for a rejected value", async () => {
    expect(await failedSave(serverAnswer(400, { message: "startTime cannot be greater than track length" }))).toBe(
      "startTime cannot be greater than track length"
    )
  })

  it("shows the admin's own text for a server failure", async () => {
    expect(await failedSave(serverAnswer(500, { message: "Internal detail." }))).toBe(
      "An error occurred. Please try again later."
    )
  })
})
