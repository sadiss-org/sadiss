import MockAdapter from "axios-mock-adapter"
import { afterEach, describe, expect, it } from "vitest"
import apiClient from "../src/api/axiosInstance"
import { storeTrack } from "../src/api/trackService"
import { StoreTrack } from "../src/types"

const mock = new MockAdapter(apiClient)

const track = (fields: Partial<StoreTrack>): StoreTrack => ({
  name: "choir piece",
  partialFile: null,
  midiFiles: {},
  mode: "choir",
  ttsFiles: {},
  notes: "",
  waveform: "sine",
  ttsRate: 1,
  isPublic: false,
  ...fields,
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

    expect(names).toEqual(["midifile_0_soprano", "midifile_1_alto_take_2"])
  })

  it("sends the partials file as before", async () => {
    const names = await sentFileNames(
      track({ partialFile: new File(["p"], "partials.txt") })
    )

    expect(names).toEqual(["partialfile_partials"])
  })
})
