export default interface StoreTrack {
  name: string
  partialFile: File | null
  /** One MIDI file per voice, by voice number from 0; the server builds the partials from them. */
  midiFiles: Record<number, File>
  mode: "choir" | "nonChoir"
  ttsFiles: Record<number, Record<string, File>>
  notes: string
  waveform: string
  ttsRate: number
  isPublic: boolean
}
