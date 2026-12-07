import { flushPromises, mount } from "@vue/test-utils"
import { createPinia } from "pinia"
import { describe, expect, it, vi } from "vitest"
import EditTrackView from "../src/views/EditTrackView.vue"
import i18n from "../src/i18n.config"
import { editTrack } from "../src/api"

vi.mock("../src/api", () => ({ editTrack: vi.fn(), downloadTrack: vi.fn() }))
vi.mock("vue-router", () => ({ useRouter: () => ({ push: vi.fn() }) }))

describe("EditTrackView: changes the server does not save", () => {
  it("shows the reason at the top of the form", async () => {
    Element.prototype.scrollIntoView = () => {}
    const rejection = "TTS rate must be a number from 0.2 to 1.5."
    vi.mocked(editTrack).mockRejectedValue(new Error(rejection))
    const view = mount(EditTrackView, {
      props: { trackId: "track-1" },
      global: { plugins: [i18n, createPinia()], stubs: ["RouterLink"] },
    })

    await view.find("button[type=submit]").trigger("click")
    await flushPromises()

    expect(vi.mocked(editTrack)).toHaveBeenCalledWith(
      "track-1",
      expect.objectContaining({ mode: "nonChoir" })
    )
    expect(view.find("p.text-danger").text()).toBe(rejection)
  })
})
