import MockAdapter from "axios-mock-adapter"
import { afterEach, describe, expect, it } from "vitest"
import apiClient from "../src/api/axiosInstance"
import { editTrack, storeTrack } from "../src/api/trackService"
import { StoreTrack } from "../src/types"

const mock = new MockAdapter(apiClient)

const track = (
  partials: { partialFile: File | null } | { midiFiles: Record<number, File> }
): StoreTrack => ({
  name: "choir piece",
  mode: "choir",
  ttsFiles: {},
  notes: "",
  waveform: "sine",
  ttsRate: 1,
  isPublic: false,
  ...partials,
})

/** The names of the file parts storeTrack sends. */
const sentFileNames = async (trackToStore: StoreTrack) => {
  let sent: FormData | undefined
  mock.onPost("/api/track/create").reply(config => {
    sent = config.data
    return [201, {}]
  })
  await storeTrack(trackToStore)
  return (sent?.getAll("files") ?? []).map(part =>
    part instanceof File ? part.name : part
  )
}

describe("storeTrack", () => {
  afterEach(() => {
    mock.reset()
  })

  it("sends one MIDI part per voice, named with the voice and the file name", async () => {
    const names = await sentFileNames(
      track({
        midiFiles: {
          0: new File(["a"], "soprano.mid"),
          1: new File(["b"], "alto_take_2.mid"),
        },
      })
    )

    expect(names).toEqual([
      "midifile_0_soprano.mid",
      "midifile_1_alto_take_2.mid",
    ])
  })

  it("sends the partials file as before", async () => {
    const names = await sentFileNames(
      track({ partialFile: new File(["p"], "partials.txt") })
    )

    expect(names).toEqual(["partialfile_partials"])
  })

  it("names a MIDI part after a file without an extension in full", async () => {
    const names = await sentFileNames(
      track({ midiFiles: { 0: new File(["a"], "bass") } })
    )

    expect(names).toEqual(["midifile_0_bass"])
  })

  it("keeps the whole name of a partials or TTS file without an extension", async () => {
    const names = await sentFileNames({
      ...track({ partialFile: new File(["p"], "partials") }),
      ttsFiles: { 0: { "en-US": new File(["t"], "lyrics") } },
    })

    expect(names).toEqual(["partialfile_partials", "ttsfile_0_en-US_lyrics"])
  })
})

describe("storeTrack when the server does not store the track", () => {
  afterEach(() => {
    mock.reset()
  })

  const failureOf = async () => {
    try {
      await storeTrack(track({ partialFile: new File(["p"], "partials.txt") }))
    } catch (error) {
      return error instanceof Error ? error.message : String(error)
    }
    throw new Error("expected storeTrack to fail")
  }

  it("passes on the server's message for a rejected track", async () => {
    mock
      .onPost("/api/track/create")
      .reply(400, { message: 'Voice file "alto.mid": notes overlap at 0.500 s.' })

    expect(await failureOf()).toBe(
      'Voice file "alto.mid": notes overlap at 0.500 s.'
    )
  })

  it("says an error occurred for any other answer, whatever the server wrote", async () => {
    mock
      .onPost("/api/track/create")
      .reply(500, { message: "An unexpected error occurred." })

    expect(await failureOf()).toBe("An error occurred. Please try again later.")
  })

  it("says the server did not answer when no answer came", async () => {
    mock.onPost("/api/track/create").networkError()

    expect(await failureOf()).toBe(
      "No response from server. Please try again later."
    )
  })
})

describe("editTrack when the server does not save the changes", () => {
  afterEach(() => {
    mock.reset()
  })

  const failureOf = async () => {
    try {
      await editTrack("track-1", track({ partialFile: null }))
    } catch (error) {
      return error instanceof Error ? error.message : String(error)
    }
    throw new Error("expected editTrack to fail")
  }

  it("passes on the server's message for rejected changes", async () => {
    mock
      .onPost("/api/track/edit/track-1")
      .reply(400, { message: "TTS rate must be a number from 0.2 to 1.5." })

    expect(await failureOf()).toBe("TTS rate must be a number from 0.2 to 1.5.")
  })

  it.each([
    [403, "Only its creator may change this track."],
    [404, "Track not found."],
    [409, "Stop playback before deleting this track."],
  ])("passes on the server's message for a refusal (%i)", async (status, message) => {
    mock.onPost("/api/track/edit/track-1").reply(status, { message })

    expect(await failureOf()).toBe(message)
  })

  it("says an error occurred for a server failure, whatever the server wrote", async () => {
    mock
      .onPost("/api/track/edit/track-1")
      .reply(500, { message: "An unexpected error occurred." })

    expect(await failureOf()).toBe("An error occurred. Please try again later.")
  })
})
