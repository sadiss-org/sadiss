interface StoreTrackFields {
  name: string
  ttsFiles: Record<number, Record<string, File>>
  notes: string
  waveform: string
  ttsRate: number
  isPublic: boolean
}

/**
 * A track as the form sends it. The partials come from a partials file or, in choir mode only,
 * from one MIDI file per voice (`midiFiles`, by voice number from 0), never from both.
 */
type StoreTrack = StoreTrackFields &
  (
    | { mode: "choir" | "nonChoir"; partialFile: File | null; midiFiles?: undefined }
    | { mode: "choir"; partialFile?: undefined; midiFiles: Record<number, File> }
  )

export default StoreTrack
