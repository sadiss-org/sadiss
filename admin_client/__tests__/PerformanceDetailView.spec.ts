import { mount, flushPromises } from "@vue/test-utils"
import { describe, it, expect, vi, beforeEach } from "vitest"
import i18n from "../src/i18n.config"
import PerformanceDetailView from "../src/views/PerformanceDetailView.vue"
import ModalSetStartTime from "../src/components/modals/ModalSetStartTime.vue"
import PlayerControls from "../src/components/PlayerControls.vue"
import { getPerformanceWithTracks, loadTrackForPlayback } from "../src/api"
import { FakeWebSocket } from "./fakeWebSocket"
import { createPinia, setActivePinia } from "pinia"
import ActionButtonLink from "../src/components/ActionButtonLink.vue"
import { useUserStore } from "../src/stores/useUserStore"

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

const mockPerformanceByCreator = (creatorId: string) => {
  vi.mocked(getPerformanceWithTracks).mockResolvedValue({
    _id: "performance-1",
    name: "Test Performance",
    creator: { _id: creatorId, username: "tester" },
    isPublic: true,
    tracks: [buildTrack()],
    trackCount: 1,
  })
}

describe("PerformanceDetailView: what each user may change", () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    mockPerformanceByCreator("user-owner")
    vi.mocked(loadTrackForPlayback).mockResolvedValue(120)
  })

  const mountAs = async (userId: string) => {
    useUserStore().loggedInUserId = userId
    const wrapper = await mountView()
    await wrapper.find(".list-entry").trigger("click")
    await flushPromises()
    return wrapper
  }

  const changeControls = (wrapper: Awaited<ReturnType<typeof mountAs>>) => ({
    addTracks: wrapper
      .findAllComponents(ActionButtonLink)
      .filter(link =>
        String(link.props("to")).endsWith("/performance-1/add-tracks")
      ),
    deleteTrack: wrapper.findAll(".list-entry .button-secondary"),
    dragHandle: wrapper.findAll(".drag-handle"),
    setStartTime: wrapper.findAll("button.icon-and-label"),
    startTimeModal: wrapper.findAllComponents(ModalSetStartTime),
  })

  it("offers the creator every change", async () => {
    const controls = changeControls(await mountAs("user-owner"))

    expect(controls.addTracks).toHaveLength(1)
    expect(controls.deleteTrack).toHaveLength(1)
    expect(controls.dragHandle).toHaveLength(1)
    expect(controls.setStartTime).toHaveLength(1)
    expect(controls.startTimeModal).toHaveLength(1)
  })

  it("shows anyone else the performance without a way to change it", async () => {
    const wrapper = await mountAs("user-other")
    const controls = changeControls(wrapper)

    expect(controls.addTracks).toHaveLength(0)
    expect(controls.deleteTrack).toHaveLength(0)
    expect(controls.dragHandle).toHaveLength(0)
    expect(controls.setStartTime).toHaveLength(0)
    expect(controls.startTimeModal).toHaveLength(0)
    expect(wrapper.text()).toContain("00.00")
  })
})

describe("PerformanceDetailView: who may play the performance", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())
    mockPerformanceByCreator("user-owner")
    vi.mocked(loadTrackForPlayback).mockResolvedValue(120)
  })

  const selectTrackAs = async (userId: string) => {
    useUserStore().loggedInUserId = userId
    const wrapper = await mountView()
    await wrapper.find(".list-entry").trigger("click")
    await flushPromises()
    return wrapper
  }

  it("lets the creator load a track and control playback", async () => {
    const wrapper = await selectTrackAs("user-owner")

    expect(vi.mocked(loadTrackForPlayback)).toHaveBeenCalledTimes(1)
    expect(wrapper.findAllComponents(PlayerControls)).toHaveLength(1)
  })

  it("lets no one else load a track or control playback", async () => {
    const wrapper = await selectTrackAs("user-other")

    expect(vi.mocked(loadTrackForPlayback)).not.toHaveBeenCalled()
    expect(wrapper.findAllComponents(PlayerControls)).toHaveLength(0)
  })
})

describe("PerformanceDetailView: start time display", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())
    useUserStore().loggedInUserId = "user-1"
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
