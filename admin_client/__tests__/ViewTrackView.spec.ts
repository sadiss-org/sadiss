import { beforeEach, describe, expect, it } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { mount, RouterLinkStub } from "@vue/test-utils"
import i18n from "../src/i18n.config"
import ViewTrackView from "../src/views/ViewTrackView.vue"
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
  return mount(ViewTrackView, {
    props: { trackId: "track-1" },
    global: {
      plugins: [i18n],
      stubs: { RouterLink: RouterLinkStub },
    },
  })
}

const linksToEdit = (wrapper: ReturnType<typeof mountAs>) =>
  wrapper
    .findAllComponents(RouterLinkStub)
    .filter(link => {
      const to = link.props().to
      return typeof to === "object" && "name" in to && to.name === "EditTrack"
    })

describe("the read-only track page", () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it("offers the creator to edit the track", () => {
    expect(linksToEdit(mountAs("user-owner"))).toHaveLength(1)
  })

  it("offers no edit to anyone else", () => {
    expect(linksToEdit(mountAs("user-other"))).toHaveLength(0)
  })
})
