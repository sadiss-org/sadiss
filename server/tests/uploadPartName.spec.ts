import { describe, expect, it } from 'vitest'
import { midiFilePartName, partialFilePartName, readUploadPartName, ttsFilePartName } from '../types/UploadPartName'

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
