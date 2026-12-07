import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createTrackZip } from '../services/trackService'
import { createTestTrack } from './testUtils'
import { agent } from './setupTests'
import unzipper from 'unzipper'

/** The zip a track is downloaded as is built in the server's public folder. */
describe('a track zip', () => {
  let cwd = ''

  afterEach(() => {
    fs.rmSync(cwd, { recursive: true, force: true })
  })

  it('is built in a public folder that does not exist yet, as on a fresh checkout', async () => {
    const track = await createTestTrack('partials')
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'sadiss-zip-'))
    // The track's uploaded files stay where they are; only the public folder is missing.
    const uploads = process.env.UPLOADS_DIR ?? ''
    fs.symlinkSync(path.resolve(uploads), path.join(cwd, uploads))
    vi.spyOn(process, 'cwd').mockReturnValue(cwd)

    const zip = await createTrackZip(track)

    expect(path.dirname(zip)).toBe(path.join(cwd, 'public'))
    expect(fs.existsSync(zip)).toBe(true)
  })

  it('holds the frames file of a track made from MIDI files, the file a zip upload sends back as its partials', async () => {
    const res = await agent
      .post('/api/track/create')
      .field('name', 'midi track')
      .field('mode', 'choir')
      .field('waveform', 'sine')
      .attach('files', 'tests/testFiles/MidiTest_Sadiss2026.mid', 'midifile_0_MidiTest_Sadiss2026')
      .expect(201)
    const uploads = process.env.UPLOADS_DIR ?? ''
    const stored = fs.readFileSync(path.join(uploads, res.body.partialFile.fileName))
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'sadiss-zip-'))
    fs.symlinkSync(path.resolve(uploads), path.join(cwd, uploads))
    vi.spyOn(process, 'cwd').mockReturnValue(cwd)

    const zip = await unzipper.Open.file(await createTrackZip(res.body))

    const frames = zip.files.find((file) => file.path === 'midi track_frames.txt')
    expect(await frames?.buffer()).toEqual(stored)
  })
})
