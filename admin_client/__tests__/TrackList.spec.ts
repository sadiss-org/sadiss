import { beforeEach, describe, expect, it } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { mount, RouterLinkStub } from "@vue/test-utils"
import i18n from "../src/i18n.config"
import TrackList from "../src/components/TrackList.vue"
import { useTrackStore } from "../src/stores/useTrackStore"
import { useUserStore } from "../src/stores/useUserStore"
import { Track } from "../src/types"

const track: Track = {
  _id: "track-1",
  name: "Test Track",
  isPublic: true,
  mode: "choir",
  waveform: "sine",
  creator: { _id: "user-owner", username: "owner" },
  trackPerformanceId: "tp-1",
  sortOrder: 1,
  startTime: 0,
  trackLengthInChunks: 120,
  partialsCount: 2,
}

const mountAs = (userId: string) => {
  useTrackStore().tracks = [track]
  useUserStore().loggedInUserId = userId
  return mount(TrackList, {
    props: { noOptions: true },
    global: {
      plugins: [i18n],
      stubs: { RouterLink: RouterLinkStub },
    },
  })
}

const editLinks = (wrapper: ReturnType<typeof mountAs>) =>
  wrapper.findAllComponents(RouterLinkStub).filter(link => {
    const to = link.props().to
    return typeof to === "object" && "name" in to && to.name === "EditTrack"
  })

const deleteButtons = (wrapper: ReturnType<typeof mountAs>) =>
  wrapper.findAll(`button[title="${i18n.global.t("delete_track")}"]`)

describe("the track list", () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it("offers the creator to edit and delete the track", () => {
    const wrapper = mountAs("user-owner")

    expect(editLinks(wrapper)).toHaveLength(1)
    expect(deleteButtons(wrapper)).toHaveLength(1)
  })

  it("offers no edit or delete to anyone else", () => {
    const wrapper = mountAs("user-other")

    expect(editLinks(wrapper)).toHaveLength(0)
    expect(deleteButtons(wrapper)).toHaveLength(0)
  })
})
