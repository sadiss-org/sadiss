import { mount, flushPromises } from "@vue/test-utils"
import { describe, it, expect, vi, beforeEach } from "vitest"
import i18n from "../src/i18n.config"
import PerformanceDetailView from "../src/views/PerformanceDetailView.vue"
import ModalSetStartTime from "../src/components/modals/ModalSetStartTime.vue"
import { deleteTrackFromPerformance, getPerformanceWithTracks, loadTrackForPlayback } from "../src/api"
import { serverAnswer } from "./serverRefusal"
import { FakeWebSocket } from "./fakeWebSocket"

vi.mock("../src/api", () => ({
  getPerformanceWithTracks: vi.fn(),
  loadTrackForPlayback: vi.fn(),
  updateTrackPerformanceOrder: vi.fn(),
  deleteTrackFromPerformance: vi.fn(),
  setStartTime: vi.fn(),
}))

vi.stubGlobal("WebSocket", FakeWebSocket)

const buildTrack = () => ({
  _id: "track-1",
  name: "Test Track",
  isPublic: true,
  mode: "choir" as const,
  waveform: "sine" as const,
  creator: { _id: "user-1", username: "tester" },
  trackPerformanceId: "tp-1",
  sortOrder: 1,
  startTime: 0,
  trackLengthInChunks: 120,
  partialsCount: 2,
})

const mountView = async () => {
  const wrapper = mount(PerformanceDetailView, {
    props: { performanceId: "performance-1" },
    global: {
      plugins: [i18n],
      stubs: { RouterLink: true, ActionButtonLink: true, VueDraggable: false },
    },
  })
  await flushPromises()
  return wrapper
}

describe("PerformanceDetailView: start time display", () => {
  beforeEach(() => {
    vi.mocked(getPerformanceWithTracks).mockResolvedValue({
      _id: "performance-1",
      name: "Test Performance",
      creator: { _id: "user-1", username: "tester" },
      isPublic: true,
      tracks: [buildTrack()],
      trackCount: 1,
    } as any)
    vi.mocked(loadTrackForPlayback).mockResolvedValue(120)
  })

  it("shows the saved start time without refetching the performance", async () => {
    const wrapper = await mountView()

    // The modal only exists once a track is selected.
    await wrapper.find(".list-entry").trigger("click")
    await flushPromises()

    expect(wrapper.text()).toContain("00.00")

    const modal = wrapper.findComponent(ModalSetStartTime)
    expect(modal.exists()).toBe(true)

    // Saving reports the stored value back to the view.
    modal.vm.$emit("confirm", 42)
    await flushPromises()

    expect(wrapper.text()).toContain("00.42")
    // The list must update from the emitted value alone, not another round trip.
    expect(vi.mocked(getPerformanceWithTracks)).toHaveBeenCalledTimes(1)
  })
})

describe("PerformanceDetailView: removing a track from the performance", () => {
  const twoTracks = () => [
    { ...buildTrack(), _id: "track-1", name: "First Track", trackPerformanceId: "tp-1" },
    { ...buildTrack(), _id: "track-2", name: "Second Track", trackPerformanceId: "tp-2" },
  ]

  beforeEach(() => {
    vi.mocked(getPerformanceWithTracks).mockResolvedValue({
      _id: "performance-1",
      name: "Test Performance",
      creator: { _id: "user-1", username: "tester" },
      isPublic: true,
      tracks: twoTracks(),
      trackCount: 2,
    } as any)
    vi.stubGlobal("confirm", () => true)
  })

  it("removes the track whose button was pressed", async () => {
    vi.mocked(deleteTrackFromPerformance).mockResolvedValue(undefined as any)
    const wrapper = await mountView()

    await wrapper.findAll(".list-entry .button-secondary")[0].trigger("click")
    await flushPromises()

    expect(vi.mocked(deleteTrackFromPerformance)).toHaveBeenCalledWith("tp-1")
    expect(wrapper.text()).not.toContain("First Track")
    expect(wrapper.text()).toContain("Second Track")
  })

  it("tells the user why the server refused and keeps the track", async () => {
    const refusal = "A performance is playing this track. Try again once it has stopped."
    vi.mocked(deleteTrackFromPerformance).mockRejectedValue(serverAnswer(409, { message: refusal }))
    const alert = vi.fn()
    vi.stubGlobal("alert", alert)
    const wrapper = await mountView()

    await wrapper.findAll(".list-entry .button-secondary")[0].trigger("click")
    await flushPromises()

    expect(alert).toHaveBeenCalledWith(refusal)
    expect(wrapper.text()).toContain("First Track")
    expect(wrapper.text()).toContain("Second Track")
  })
})
