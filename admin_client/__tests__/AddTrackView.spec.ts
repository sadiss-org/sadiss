import { flushPromises, mount } from "@vue/test-utils"
import { createPinia } from "pinia"
import { afterEach, describe, expect, it, vi } from "vitest"
import AddTrackView from "../src/views/AddTrackView.vue"
import FileUploadInput from "../src/components/FileUploadInput.vue"
import i18n from "../src/i18n.config"
import { storeTrack } from "../src/api"

vi.mock("../src/api", () => ({ storeTrack: vi.fn() }))
vi.mock("vue-router", () => ({ useRouter: () => ({ push: vi.fn() }) }))

// The message the server sends for a voice file whose notes overlap.
const overlap = 'Voice file "alto.mid": notes overlap at 0.500 s.'

const mountView = () =>
  mount(AddTrackView, {
    attachTo: document.body,
    global: { plugins: [i18n, createPinia()], stubs: ["RouterLink"] },
  })

type View = ReturnType<typeof mountView>

/** A choir track with its partials from one MIDI file, for one voice. */
const fillInMidiTrack = async (view: View) => {
  await view.find("#isChoir").setValue(true)
  await view.find("#partialsSource").setValue("true")
  await view
    .findAllComponents(FileUploadInput)
    .filter(upload => upload.props("buttonText") === "Select MIDI File")[0]
    .trigger("drop", {
      dataTransfer: { files: [new File(["a"], "alto.mid")] },
    })
}

const submit = async (view: View) => {
  await view.find("button[type=submit]").trigger("click")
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
    vi.mocked(storeTrack).mockRejectedValue(new Error(overlap))
    const view = mountView()
    await fillInMidiTrack(view)

    await submit(view)
    // The same rejection again: the message is already shown, but may be scrolled away.
    await submit(view)

    expect(view.text()).toContain(overlap)
    expect(scrolledTo).toEqual([overlap, overlap])
    view.unmount()
  })

  it("shows only the form's own message once the next attempt fails before reaching the server", async () => {
    Element.prototype.scrollIntoView = () => {}
    vi.mocked(storeTrack).mockRejectedValue(new Error(overlap))
    const view = mountView()
    await fillInMidiTrack(view)
    await submit(view)

    await view.find("#numberOfVoices").setValue(2)
    await submit(view)

    expect(view.findAll("p.text-danger").map(line => line.text())).toEqual([
      "MIDI file missing for voice 2.",
    ])
    view.unmount()
  })
})
