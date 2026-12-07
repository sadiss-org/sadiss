import { flushPromises, mount } from "@vue/test-utils"
import { createPinia } from "pinia"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import FileUploadInput from "../src/components/FileUploadInput.vue"
import TrackForm from "../src/components/TrackForm.vue"
import i18n from "../src/i18n.config"
import { StoreTrack } from "../src/types"

const mountForm = () =>
  mount(TrackForm, {
    props: { save: vi.fn<(track: StoreTrack) => Promise<void>>() },
    global: { plugins: [i18n, createPinia()], stubs: ["RouterLink"] },
  })

type Form = ReturnType<typeof mountForm>

const useChoirMode = (form: Form) => form.find("#isChoir").setValue(true)

const chooseMidi = (form: Form) =>
  form.find("#partialsSource").setValue("true")

const pickFile = (form: Form, buttonText: string, file: File) => {
  const input = form
    .findAllComponents(FileUploadInput)
    .find(upload => upload.props("buttonText") === buttonText)
  if (!input) {
    throw new Error(`no file input "${buttonText}"`)
  }
  input.vm.$emit("fileSelected", file)
}

const midiInputs = (form: Form) =>
  form
    .findAllComponents(FileUploadInput)
    .filter(upload => upload.props("buttonText") === "Select MIDI File")

/** The tracks the form has handed to its save, oldest first. */
const saved = (form: Form) => {
  const save = form.props("save")
  if (!save) {
    throw new Error("the form was mounted without a save")
  }
  return vi.mocked(save).mock.calls
}

const submitted = async (form: Form) => {
  await form.find("button[type=submit]").trigger("click")
  await flushPromises()
  const calls = saved(form)
  if (!calls.length) {
    throw new Error("the form sent nothing")
  }
  return calls[calls.length - 1][0]
}

describe("TrackForm: partials from MIDI files", () => {
  // jsdom has no layout, so it has no scrollIntoView for the error line.
  const ownScrollIntoView = Element.prototype.scrollIntoView
  beforeAll(() => {
    Element.prototype.scrollIntoView = () => {}
  })
  afterAll(() => {
    Element.prototype.scrollIntoView = ownScrollIntoView
  })

  it("shows one MIDI input per voice instead of the partials file input", async () => {
    const form = mountForm()
    await useChoirMode(form)

    await chooseMidi(form)
    await form.find("#numberOfVoices").setValue(3)

    expect(form.text()).not.toContain("Select Partials File")
    expect(midiInputs(form).length).toBe(3)
  })

  it("offers MIDI only in choir mode", () => {
    const form = mountForm()

    expect(form.find("#partialsSource").exists()).toBe(false)
    expect(midiInputs(form).length).toBe(0)
  })

  it("sends the MIDI files of the voices shown and no partials file", async () => {
    const form = mountForm()
    await useChoirMode(form)
    pickFile(form, "Select Partials File", new File(["p"], "partials.txt"))
    await chooseMidi(form)
    await form.find("#numberOfVoices").setValue(2)
    const soprano = new File(["a"], "soprano.mid")
    const alto = new File(["b"], "alto.mid")
    midiInputs(form)[0].vm.$emit("fileSelected", soprano)
    midiInputs(form)[1].vm.$emit("fileSelected", alto)

    // Fewer voices than files chosen: the file of the voice no longer shown is not sent.
    await form.find("#numberOfVoices").setValue(1)
    const track = await submitted(form)

    expect(track.partialFile).toBeUndefined()
    expect(track.midiFiles).toEqual({ 0: soprano })
  })

  it("sends no MIDI files once the partials file is chosen again or choir mode is left", async () => {
    const form = mountForm()
    await useChoirMode(form)
    await chooseMidi(form)
    midiInputs(form)[0].vm.$emit("fileSelected", new File(["a"], "a.mid"))

    await form.find("#partialsSource").setValue("false")
    expect((await submitted(form)).midiFiles).toBeUndefined()

    await chooseMidi(form)
    await form.find("#isChoir").setValue(false)
    expect((await submitted(form)).midiFiles).toBeUndefined()
  })

  it("sends nothing and names the voice that has no MIDI file", async () => {
    const form = mountForm()
    await useChoirMode(form)
    await chooseMidi(form)
    await form.find("#numberOfVoices").setValue(3)
    midiInputs(form)[0].vm.$emit("fileSelected", new File(["a"], "a.mid"))
    midiInputs(form)[1].vm.$emit("fileSelected", new File(["b"], "b.mid"))

    await form.find("button[type=submit]").trigger("click")
    await flushPromises()

    expect(saved(form)).toEqual([])
    expect(form.text()).toContain("MIDI file missing for voice 3.")
  })
})
