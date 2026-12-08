import { flushPromises, mount } from "@vue/test-utils"
import { createPinia, setActivePinia } from "pinia"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { nextTick } from "vue"
import FileUploadInput from "../src/components/FileUploadInput.vue"
import TrackForm from "../src/components/TrackForm.vue"
import i18n from "../src/i18n.config"
import { useTrackStore } from "../src/stores/useTrackStore"
import { StoreTrack, Track } from "../src/types"

const mountForm = () =>
  mount(TrackForm, {
    props: {
      mode: "add",
      save: vi.fn<(track: StoreTrack) => Promise<void>>(),
    },
    global: { plugins: [i18n, createPinia()], stubs: ["RouterLink"] },
  })

type Form = ReturnType<typeof mountForm>

const useChoirMode = (form: Form) => form.find("#isChoir").setValue(true)

const chooseMidi = (form: Form) =>
  form.find("#partialsSource").setValue("true")

type Upload = ReturnType<Form["findComponent"]>

/** Drops a file on a file input, or something that is no file (null), which clears it. */
const drop = (upload: Upload, file: File | null) =>
  upload.trigger("drop", { dataTransfer: { files: file ? [file] : [] } })

const fileInput = (form: Form, buttonText: string) => {
  const input = form
    .findAllComponents(FileUploadInput)
    .find(upload => upload.props("buttonText") === buttonText)
  if (!input) {
    throw new Error(`no file input "${buttonText}"`)
  }
  return input
}

const pickFile = (form: Form, buttonText: string, file: File | null) =>
  drop(fileInput(form, buttonText), file)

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

// jsdom has no layout, so it has no scrollIntoView for the error line.
const ownScrollIntoView = Element.prototype.scrollIntoView
const scrollIntoView = vi.fn<Element["scrollIntoView"]>()
beforeAll(() => {
  Element.prototype.scrollIntoView = scrollIntoView
})
afterAll(() => {
  Element.prototype.scrollIntoView = ownScrollIntoView
})

describe("TrackForm: partials from MIDI files", () => {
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
    await pickFile(form, "Select Partials File", new File(["p"], "partials.txt"))
    await chooseMidi(form)
    await form.find("#numberOfVoices").setValue(2)
    const soprano = new File(["a"], "soprano.mid")
    const alto = new File(["b"], "alto.mid")
    await drop(midiInputs(form)[0], soprano)
    await drop(midiInputs(form)[1], alto)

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
    await drop(midiInputs(form)[0], new File(["a"], "a.mid"))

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
    await drop(midiInputs(form)[0], new File(["a"], "a.mid"))
    await drop(midiInputs(form)[1], new File(["b"], "b.mid"))

    await form.find("button[type=submit]").trigger("click")
    await flushPromises()

    expect(saved(form)).toEqual([])
    expect(form.text()).toContain("MIDI file missing for voice 3.")
  })

  it("refuses a voice count that is not a whole number of at least 1", async () => {
    const form = mountForm()
    await useChoirMode(form)
    await chooseMidi(form)
    await drop(midiInputs(form)[0], new File(["a"], "a.mid"))

    for (const count of ["", "0", "1.5"]) {
      await form.find("#numberOfVoices").setValue(count)
      await form.find("button[type=submit]").trigger("click")
      await flushPromises()

      expect(saved(form)).toEqual([])
      expect(form.text()).toContain(
        "Voice count must be a whole number of at least 1."
      )
    }
  })
})

describe("TrackForm: a cleared file input", () => {
  it("shows no file and sends no MIDI file for its voice", async () => {
    const form = mountForm()
    await useChoirMode(form)
    await chooseMidi(form)
    await drop(midiInputs(form)[0], new File(["a"], "a.mid"))

    await drop(midiInputs(form)[0], null)
    await form.find("button[type=submit]").trigger("click")
    await flushPromises()

    expect(midiInputs(form)[0].text()).toContain("No file selected")
    expect(saved(form)).toEqual([])
    expect(form.text()).toContain("MIDI file missing for voice 1.")
  })

  it("sends no partials file and no TTS file once they are cleared", async () => {
    const form = mountForm()
    await pickFile(form, "Select Partials File", new File(["p"], "p.txt"))
    await pickFile(form, "Select Text to Speech File", new File(["t"], "t.srt"))

    await pickFile(form, "Select Partials File", null)
    await pickFile(form, "Select Text to Speech File", null)
    const track = await submitted(form)

    expect(fileInput(form, "Select Partials File").text()).toContain(
      "No file selected"
    )
    expect(track.partialFile).toBeNull()
    expect(Object.values(track.ttsFiles).flatMap(Object.values)).toEqual([])
  })
})

describe("TrackForm: the error line", () => {
  it("sits in the form and is scrolled to the middle of the window, clear of the fixed top bar", async () => {
    const form = mountForm()
    await useChoirMode(form)
    await chooseMidi(form)
    scrollIntoView.mockClear()

    await form.find("button[type=submit]").trigger("click")
    await flushPromises()

    const errorLine = form.find("form > p.text-danger")
    expect(errorLine.text()).toBe("MIDI file missing for voice 1.")
    expect(scrollIntoView.mock.contexts).toEqual([errorLine.element])
    expect(scrollIntoView).toHaveBeenCalledWith({
      behavior: "smooth",
      block: "center",
    })
  })
})

const storedTrack = (isPublic: boolean): Track => ({
  _id: "track-1",
  name: "Stored",
  isPublic,
  notes: "",
  mode: "choir",
  waveform: "sine",
  creator: { _id: "user-1", username: "someone" },
  ttsRate: 1,
  trackPerformanceId: "",
  sortOrder: 0,
  startTime: 0,
  trackLengthInChunks: 1,
  partialsCount: 1,
})

describe("TrackForm: editing a stored track", () => {
  it.each([true, false])(
    "shows and saves the track's public setting (%s) unchanged",
    async isPublic => {
      const pinia = createPinia()
      setActivePinia(pinia)
      useTrackStore().tracks = [storedTrack(isPublic)]
      const save = vi.fn<(track: StoreTrack) => Promise<void>>()
      const form = mount(TrackForm, {
        props: { mode: "edit", trackId: "track-1", save },
        global: { plugins: [i18n, pinia], stubs: ["RouterLink"] },
      })
      // The form fills itself from the stored track once mounted.
      await nextTick()

      expect(form.find<HTMLInputElement>("#isPublic").element.checked).toBe(
        isPublic
      )

      await form.find("textarea").setValue("only the notes change")
      await form
        .findAll("button")
        .find(button => button.text() === "Save changes")
        ?.trigger("click")
      await flushPromises()

      expect(save.mock.calls.map(([track]) => track.isPublic)).toEqual([
        isPublic,
      ])
    }
  )
})

describe("TrackForm: props of each mode", () => {
  it("warns about no missing prop when adding, editing or viewing", () => {
    const warnings: string[] = []
    const warnHandler = (message: string) => {
      warnings.push(message)
    }
    const save = vi.fn<(track: StoreTrack) => Promise<void>>()
    const global = {
      plugins: [i18n, createPinia()],
      stubs: ["RouterLink"],
      config: { warnHandler },
    }

    mount(TrackForm, { props: { mode: "add", save }, global })
    mount(TrackForm, { props: { mode: "edit", trackId: "t", save }, global })
    mount(TrackForm, { props: { mode: "view", trackId: "t" }, global })

    expect(warnings.filter(w => w.includes("Missing required prop"))).toEqual(
      []
    )
  })
})

describe("FileUploadInput: a file picked in the file dialog", () => {
  it("is read and then let go, so that picking it again counts as a new pick", async () => {
    const upload = mount(FileUploadInput, {
      props: { buttonText: "Select" },
      global: { plugins: [i18n] },
    })
    const input = upload.find("input[type=file]")
    const file = new File(["a"], "a.mid")
    // jsdom cannot hold a picked file, so the input gets what a browser holds after a pick.
    let value = "C:\\fakepath\\a.mid"
    Object.defineProperty(input.element, "files", { value: [file] })
    Object.defineProperty(input.element, "value", {
      get: () => value,
      set: (next: string) => {
        value = next
      },
    })

    await input.trigger("change")

    expect(upload.emitted("update:modelValue")).toEqual([[file]])
    expect(value).toBe("")
  })
})
