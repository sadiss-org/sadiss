import { mount, flushPromises } from "@vue/test-utils"
import { describe, it, expect, vi, beforeEach } from "vitest"
import i18n from "../src/i18n.config"
import PerformanceDetailView from "../src/views/PerformanceDetailView.vue"
import ModalSetStartTime from "../src/components/modals/ModalSetStartTime.vue"
import PlayerControls from "../src/components/PlayerControls.vue"
import {
  deleteTrackFromPerformance,
  getPerformanceWithTracks,
  loadTrackForPlayback,
} from "../src/api"
import { serverAnswer } from "./serverRefusal"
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
  creator: "user-1",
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

// The shape GET /api/performance/:id/with-tracks answers with.
const mockPerformanceByCreator = (creatorId: string) => {
  vi.mocked(getPerformanceWithTracks).mockResolvedValue({
    _id: "performance-1",
    name: "Test Performance",
    creator: { _id: creatorId, username: "tester" },
    tracks: [buildTrack()],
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

describe("PerformanceDetailView: removing a track from the performance", () => {
  const secondTrack = {
    ...buildTrack(),
    _id: "track-2",
    name: "Second Track",
    trackPerformanceId: "tp-2",
    sortOrder: 2,
  }

  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())
    useUserStore().loggedInUserId = "user-1"
    vi.mocked(getPerformanceWithTracks).mockResolvedValue({
      _id: "performance-1",
      name: "Test Performance",
      creator: { _id: "user-1", username: "tester" },
      tracks: [buildTrack(), secondTrack],
    })
    vi.mocked(loadTrackForPlayback).mockResolvedValue(120)
    vi.mocked(deleteTrackFromPerformance).mockResolvedValue()
    vi.stubGlobal("confirm", () => true)
  })

  const rowNames = (wrapper: Awaited<ReturnType<typeof mountView>>) =>
    wrapper.findAll(".list-entry").map(row => row.text())

  const removeRow = async (
    wrapper: Awaited<ReturnType<typeof mountView>>,
    index: number
  ) => {
    const removeButtons = wrapper.findAll(".list-entry .button-secondary")
    await removeButtons[index].trigger("click")
    await flushPromises()
  }

  it("tells the user why the server refused and keeps the track", async () => {
    const refusal =
      "A performance is playing this track. Try again once it has stopped."
    vi.mocked(deleteTrackFromPerformance).mockRejectedValue(
      serverAnswer(409, { message: refusal })
    )
    const alert = vi.fn()
    vi.stubGlobal("alert", alert)
    const wrapper = await mountView()

    await removeRow(wrapper, 0)

    expect(alert).toHaveBeenCalledWith(refusal)
    expect(rowNames(wrapper)).toHaveLength(2)
  })

  it("removes the track whose button was clicked when none is selected", async () => {
    const wrapper = await mountView()

    await removeRow(wrapper, 0)

    expect(vi.mocked(deleteTrackFromPerformance)).toHaveBeenCalledWith("tp-1")
    expect(rowNames(wrapper)).toHaveLength(1)
    expect(rowNames(wrapper)[0]).toContain("Second Track")
  })

  it("removes the clicked track and keeps another selected track selected", async () => {
    const wrapper = await mountView()
    await wrapper.findAll(".list-entry")[1].trigger("click")
    await flushPromises()

    await removeRow(wrapper, 0)

    expect(rowNames(wrapper)).toHaveLength(1)
    expect(rowNames(wrapper)[0]).toContain("Second Track")
    expect(wrapper.find(".list-entry").classes()).toContain("bg-secondary")
    expect(wrapper.findAllComponents(PlayerControls)).toHaveLength(1)
  })

  it("leaves nothing selected when the selected track is removed", async () => {
    const wrapper = await mountView()
    await wrapper.findAll(".list-entry")[0].trigger("click")
    await flushPromises()

    await removeRow(wrapper, 0)

    expect(rowNames(wrapper)[0]).toContain("Second Track")
    expect(wrapper.find(".list-entry").classes()).not.toContain("bg-secondary")
    expect(wrapper.findAllComponents(PlayerControls)).toHaveLength(0)
  })
})

describe("PerformanceDetailView: the same track twice in a performance", () => {
  const secondCopy = {
    ...buildTrack(),
    trackPerformanceId: "tp-2",
    sortOrder: 2,
    startTime: 42,
  }

  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())
    useUserStore().loggedInUserId = "user-1"
    vi.mocked(getPerformanceWithTracks).mockResolvedValue({
      _id: "performance-1",
      name: "Test Performance",
      creator: { _id: "user-1", username: "tester" },
      tracks: [buildTrack(), secondCopy],
    })
    vi.mocked(deleteTrackFromPerformance).mockResolvedValue()
    vi.stubGlobal("confirm", () => true)
  })

  it("shows both copies", async () => {
    const wrapper = await mountView()

    expect(wrapper.findAll(".list-entry")).toHaveLength(2)
  })

  // Each row is keyed by its place in the performance, so removing one copy
  // removes that copy's row and leaves the other copy's row as it was.
  it("removes the row of the copy that was removed", async () => {
    const wrapper = await mountView()
    const secondCopyRow = wrapper.findAll(".list-entry")[1].element

    await wrapper.findAll(".list-entry .button-secondary")[0].trigger("click")
    await flushPromises()

    expect(vi.mocked(deleteTrackFromPerformance)).toHaveBeenCalledWith("tp-1")
    const rows = wrapper.findAll(".list-entry")
    expect(rows).toHaveLength(1)
    expect(rows[0].text()).toContain("00.42")
    expect(rows[0].element).toBe(secondCopyRow)
  })
})

describe("PerformanceDetailView: removing the track the server is playing", () => {
  const secondTrack = {
    ...buildTrack(),
    _id: "track-2",
    name: "Second Track",
    trackPerformanceId: "tp-2",
    sortOrder: 2,
  }

  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())
    useUserStore().loggedInUserId = "user-1"
    vi.mocked(getPerformanceWithTracks).mockResolvedValue({
      _id: "performance-1",
      name: "Test Performance",
      creator: { _id: "user-1", username: "tester" },
      tracks: [buildTrack(), secondTrack],
    })
    vi.mocked(deleteTrackFromPerformance).mockResolvedValue()
    vi.stubGlobal("confirm", () => true)
  })

  // The server's word on what plays, as every admin page hears it, whether or
  // not this page started the playback or has the track selected.
  const serverReports = async (playback: object) => {
    const adminInfo = {
      activePerformancesCount: 1,
      connectedClientsCount: 0,
      serverProtocolVersion: 1,
      playback,
    }
    for (const socket of FakeWebSocket.opened.filter(open => !open.closed)) {
      socket.receive(JSON.stringify({ message: "adminInfo", adminInfo }))
    }
    await flushPromises()
  }

  const playingFirstTrack = {
    playing: true,
    trackId: "track-1",
    chunkIndex: 3,
    totalChunks: 120,
    loop: true,
  }

  const removeButtons = (wrapper: Awaited<ReturnType<typeof mountView>>) =>
    wrapper.findAll(".list-entry .button-secondary")

  it("cannot remove the playing track, and says to stop playback first", async () => {
    const wrapper = await mountView()
    await serverReports(playingFirstTrack)

    const playingButton = removeButtons(wrapper)[0]
    expect(playingButton.attributes("disabled")).toBeDefined()
    expect(playingButton.attributes("title")).toBe(
      i18n.global.t("stop_playback_before_removing")
    )

    await playingButton.trigger("click")
    await flushPromises()

    expect(vi.mocked(deleteTrackFromPerformance)).not.toHaveBeenCalled()
    expect(wrapper.findAll(".list-entry")).toHaveLength(2)
  })

  it("can remove another track while one plays", async () => {
    const wrapper = await mountView()
    await serverReports(playingFirstTrack)

    expect(removeButtons(wrapper)[1].attributes("disabled")).toBeUndefined()
    await removeButtons(wrapper)[1].trigger("click")
    await flushPromises()

    expect(vi.mocked(deleteTrackFromPerformance)).toHaveBeenCalledWith("tp-2")
  })

  it("can remove the track again once playback stops", async () => {
    const wrapper = await mountView()
    await serverReports(playingFirstTrack)
    await serverReports({ playing: false })

    expect(removeButtons(wrapper)[0].attributes("disabled")).toBeUndefined()
    await removeButtons(wrapper)[0].trigger("click")
    await flushPromises()

    expect(vi.mocked(deleteTrackFromPerformance)).toHaveBeenCalledWith("tp-1")
  })
})

describe("PerformanceDetailView: a linked track that became private", () => {
  const privateLink = {
    hidden: true as const,
    _id: "track-private",
    trackPerformanceId: "tp-private",
  }
  const thirdTrack = {
    ...buildTrack(),
    _id: "track-3",
    name: "Third Track",
    trackPerformanceId: "tp-3",
    sortOrder: 3,
  }

  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())
    useUserStore().loggedInUserId = "user-1"
    vi.mocked(getPerformanceWithTracks).mockResolvedValue({
      _id: "performance-1",
      name: "Test Performance",
      creator: { _id: "user-1", username: "tester" },
      tracks: [buildTrack(), privateLink, thirdTrack],
    })
    vi.mocked(loadTrackForPlayback).mockResolvedValue(120)
    vi.mocked(deleteTrackFromPerformance).mockResolvedValue()
    vi.stubGlobal("confirm", () => true)
  })

  it("renders the placeholder label and a remove button without track details", async () => {
    const wrapper = await mountView()
    const rows = wrapper.findAll(".list-entry")

    expect(rows).toHaveLength(3)
    expect(rows[1].text()).toContain(i18n.global.t("private_track"))
    expect(rows[1].text()).not.toContain("00.42")
    expect(rows[1].findAll("button.icon-and-label")).toHaveLength(0)
    expect(rows[1].findAll(".button-secondary")).toHaveLength(1)

    await rows[1].find(".button-secondary").trigger("click")
    await flushPromises()

    expect(vi.mocked(deleteTrackFromPerformance)).toHaveBeenCalledWith("tp-private")
    expect(wrapper.findAll(".list-entry")).toHaveLength(2)
  })

  it("cannot be removed while the server is playing it", async () => {
    const wrapper = await mountView()
    const adminInfo = {
      activePerformancesCount: 1,
      connectedClientsCount: 0,
      serverProtocolVersion: 1,
      playback: {
        playing: true,
        trackId: privateLink._id,
        chunkIndex: 3,
        totalChunks: 120,
        loop: true,
      },
    }
    for (const socket of FakeWebSocket.opened.filter(open => !open.closed)) {
      socket.receive(JSON.stringify({ message: "adminInfo", adminInfo }))
    }
    await flushPromises()

    const removeButton = wrapper.findAll(".list-entry .button-secondary")[1]
    expect(removeButton.attributes("disabled")).toBeDefined()
    expect(removeButton.attributes("title")).toBe(
      i18n.global.t("stop_playback_before_removing")
    )
  })

  it("cannot be selected", async () => {
    const wrapper = await mountView()
    await wrapper.findAll(".list-entry")[1].trigger("click")
    await flushPromises()

    expect(vi.mocked(loadTrackForPlayback)).not.toHaveBeenCalled()
    expect(wrapper.findAllComponents(PlayerControls)).toHaveLength(0)
    expect(wrapper.findAll(".list-entry")[1].classes()).not.toContain("bg-secondary")
  })

  it("is skipped as the next track", async () => {
    const wrapper = await mountView()
    await wrapper.findAll(".list-entry")[0].trigger("click")
    await flushPromises()

    const player = wrapper.findComponent(PlayerControls)
    expect(player.exists()).toBe(true)
    expect(player.props("nextTrack")).toMatchObject({ _id: "track-3", name: "Third Track" })
  })
})

describe("PerformanceDetailView: start time editor after a failed load", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())
    useUserStore().loggedInUserId = "user-1"
    mockPerformanceByCreator("user-1")
  })

  it("stays closed when the track is selected again", async () => {
    vi.mocked(loadTrackForPlayback)
      .mockRejectedValueOnce(new Error("load failed"))
      .mockResolvedValue(120)
    const wrapper = await mountView()

    // The start time button sits in the row, so the click also selects it.
    await wrapper.find("button.icon-and-label").trigger("click")
    await flushPromises()
    await wrapper.find(".list-entry").trigger("click")
    await flushPromises()

    const modal = wrapper.findComponent(ModalSetStartTime)
    expect(modal.exists()).toBe(true)
    expect(modal.vm.$attrs.modelValue).toBe(false)
  })
})

describe("PerformanceDetailView: start time display", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())
    useUserStore().loggedInUserId = "user-1"
    mockPerformanceByCreator("user-1")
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
