import { AxiosError, AxiosHeaders } from "axios"
import { flushPromises, mount } from "@vue/test-utils"
import { createPinia } from "pinia"
import { afterEach, describe, expect, it, vi } from "vitest"
import AddTrackView from "../src/views/AddTrackView.vue"
import TrackForm from "../src/components/TrackForm.vue"
import i18n from "../src/i18n.config"
import { storeTrack } from "../src/api"
import { StoreTrack } from "../src/types"

vi.mock("../src/api", () => ({ storeTrack: vi.fn() }))
vi.mock("vue-router", () => ({ useRouter: () => ({ push: vi.fn() }) }))

const rejectedWith = (message: string) => {
  const config = { headers: new AxiosHeaders() }
  return new AxiosError("Request failed", "ERR_BAD_REQUEST", config, null, {
    status: 400,
    statusText: "Bad Request",
    headers: {},
    config,
    data: { message },
  })
}

const track: StoreTrack = {
  name: "choir piece",
  mode: "choir",
  ttsFiles: {},
  notes: "",
  waveform: "sine",
  ttsRate: 1,
  isPublic: false,
}

const submit = async (view: ReturnType<typeof mount>) => {
  view.findComponent(TrackForm).vm.$emit("storeTrack", track)
  await flushPromises()
}

describe("AddTrackView: a rejected track", () => {
  const ownScrollIntoView = Element.prototype.scrollIntoView
  afterEach(() => {
    Element.prototype.scrollIntoView = ownScrollIntoView
  })

  it("scrolls the server's message into view each time a track is rejected", async () => {
    // jsdom has no layout, so it has no scrollIntoView to spy on.
    const scrolledTo: string[] = []
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolledTo.push(this.textContent ?? "")
    }
    vi.mocked(storeTrack).mockRejectedValue(
      rejectedWith("Voice file alto.mid has overlapping notes at 1.5 s.")
    )
    const view = mount(AddTrackView, {
      attachTo: document.body,
      global: { plugins: [i18n, createPinia()], stubs: ["RouterLink"] },
    })

    await submit(view)
    // The same rejection again: the message is already shown, but may be scrolled away.
    await submit(view)

    expect(view.text()).toContain(
      "Voice file alto.mid has overlapping notes at 1.5 s."
    )
    expect(scrolledTo).toEqual([
      "Voice file alto.mid has overlapping notes at 1.5 s.",
      "Voice file alto.mid has overlapping notes at 1.5 s.",
    ])
    view.unmount()
  })
})
