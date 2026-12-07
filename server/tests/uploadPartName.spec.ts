import { describe, expect, it } from 'vitest'
import {
  midiFilePartName,
  midiFilesInVoiceOrder,
  partialFilePartName,
  readUploadPartName,
  ttsFilePartName
} from '../types/UploadPartName'

describe('upload part names', () => {
  it('reads back what each builder writes, names with underscores and other prefixes included', () => {
    expect(readUploadPartName(partialFilePartName('my_ttsfile_take'))).toEqual({
      partialFile: { name: 'my_ttsfile_take' }
    })
    expect(readUploadPartName(midiFilePartName(2, 'alto_midifile_1_x.mid'))).toEqual({
      midiFile: { voice: 2, name: 'alto_midifile_1_x.mid' }
    })
    expect(readUploadPartName(ttsFilePartName(1, 'de-DE', 'partialfile_take_2'))).toEqual({
      ttsFile: { voice: '1', lang: 'de-DE', name: 'partialfile_take_2' }
    })
  })

  it('reads a name that only contains a part prefix as nothing', () => {
    expect(readUploadPartName('my_partialfile_take')).toBeNull()
    expect(readUploadPartName('midifile_soprano.mid')).toBeNull()
    expect(readUploadPartName('ttsfile_0_en-US')).toBeNull()
  })
})

describe('MIDI files in voice order', () => {
  it('puts the files of the voices below the voice count in voice order and leaves out the rest', () => {
    const files = [
      { voice: 3, file: 'bass' },
      { voice: 1, file: 'alto' },
      { voice: 0, file: 'soprano' }
    ]

    expect(midiFilesInVoiceOrder(files, 2)).toEqual({ files: ['soprano', 'alto'] })
  })

  it('names the first voice without a file, counted from 1', () => {
    const files = [
      { voice: 0, file: 'soprano' },
      { voice: 2, file: 'tenor' }
    ]

    expect(midiFilesInVoiceOrder(files, 3)).toEqual({ rejection: 'MIDI file missing for voice 2.' })
  })

  it('names a voice with more than one file, counted from 1', () => {
    const files = [
      { voice: 0, file: 'soprano' },
      { voice: 0, file: 'alto' }
    ]

    expect(midiFilesInVoiceOrder(files, 2)).toEqual({ rejection: 'More than one MIDI file for voice 1.' })
  })
})
