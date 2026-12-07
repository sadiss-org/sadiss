/**
 * The names of the file parts a track upload sends (POST /api/track/create, multipart field `files`).
 * A part's file name says what kind of file it is and what it belongs to. The admin client and the
 * server both build and read these names through this module only, so it imports nothing and runs in
 * the browser as well as on the server.
 *
 * Voices count from 0: voice N is partial index N, which the phone with choir id N plays.
 */

/** A partials file; `name` is the file's name without its extension. */
export const partialFilePartName = (name: string) => `partialfile_${name}`

/** One voice's MIDI file; `fileName` is the whole name of the chosen file. */
export const midiFilePartName = (voice: number, fileName: string) => `midifile_${voice}_${fileName}`

/** One voice's text-to-speech file in one language; `name` is the file's name without its extension. */
export const ttsFilePartName = (voice: number | string, lang: string, name: string) => `ttsfile_${voice}_${lang}_${name}`

export type UploadPartName =
  | { partialFile: { name: string } }
  | { midiFile: { voice: number; name: string } }
  | { ttsFile: { voice: string; lang: string; name: string } }

/**
 * What a part name says, or null for a name none of the builders above writes. Each pattern is
 * anchored at the start, so a name counts as one kind only, and the file name at the end is kept
 * whole, underscores included.
 */
export const readUploadPartName = (partName: string): UploadPartName | null => {
  // Every group of these patterns takes part in each match; the defaults only satisfy the type check.
  const partial = /^partialfile_(.*)$/.exec(partName)
  if (partial) {
    const [, name = ''] = partial
    return { partialFile: { name } }
  }
  const midi = /^midifile_(\d+)_(.*)$/.exec(partName)
  if (midi) {
    const [, voice = '', name = ''] = midi
    return { midiFile: { voice: Number(voice), name } }
  }
  const tts = /^ttsfile_(\d+)_([^_]+)_(.*)$/.exec(partName)
  if (tts) {
    const [, voice = '', lang = '', name = ''] = tts
    return { ttsFile: { voice, lang, name } }
  }
  return null
}
