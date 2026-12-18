import { SadissPerformance, Track, TrackPerformance } from '../models'
import { createSession, getSession, startSession, stopSession } from '../services/playbackService'
import { createTestPerformance, createTestTrack, createTestTrackPerformance } from './testUtils'
import { User } from '../models/user'
import { generateMockId } from './testUtils'
import { describe, it, expect, vi } from 'vitest'
import fs from 'fs'
import path from 'path'
import { MidiEvent, writeMidi } from 'midi-file'
import * as dotenv from 'dotenv'
import { agent } from './setupTests'
import { authCookie, mockUser } from './setupTests'

describe('trackController test', () => {
  /** A track another account created, with no files: enough to be found or refused. */
  const someoneElsesTrack = (isPublic: boolean) =>
    Track.create({ name: 'not mine', mode: 'choir', waveform: 'sine', creator: generateMockId(), isPublic })

  describe('GET /api/tracks', () => {
    it('should get all tracks from DB where deleted !== true', async () => {
      await createTestTrack()
      const res = await agent.get('/api/tracks').expect(200)
      expect(res.body.tracks.length).toBe(1)
      expect(res.body.tracks[0].name).toBe('test track')
      expect(res.body.tracks[0].mode).toBe('choir')
      expect(res.body.tracks[0].waveform).toBe('sine')
      expect(res.body.tracks[0].partialFile.origName).toBe('testPartialFile.txt')
      expect(res.body.tracks[0].creator.username).toBe(mockUser.username)

      // Set deleted flag on track
      const trackInDb = await Track.findOne({ name: 'test track' })
      trackInDb!.deleted = true
      await trackInDb!.save()

      const resGetDeleted = await agent.get('/api/tracks').expect(200)
      expect(resGetDeleted.body.tracks.length).toBe(0)
    })

    it('should return an empty array if no tracks in DB', async () => {
      const res = await agent.get('/api/tracks').expect(200)
      expect(res.body.tracks).toEqual([])
    })

    it("hides another account's private track while showing its public track and the caller's own private track", async () => {
      await someoneElsesTrack(true)
      await someoneElsesTrack(false)
      await Track.create({
        name: 'mine private',
        mode: 'choir',
        waveform: 'sine',
        creator: mockUser.id,
        isPublic: false
      })

      const res = await agent.get('/api/tracks').expect(200)

      const names = res.body.tracks.map((track: { name: string }) => track.name).sort()
      expect(names).toEqual(['mine private', 'not mine'])
    })
  })

  describe('GET /api/track/:id', () => {
    it('should return 404 if track not found', async () => {
      const nonExistantTrackId = generateMockId()
      const res = await agent.get(`/api/track/${nonExistantTrackId}`)!.expect(404)
      expect(res.body.message).toBe('Track not found.')
    })

    it('should return track if track found', async () => {
      const testTrack = {
        name: 'test track',
        mode: 'choir',
        waveform: 'sine'
      }
      const resCreate = await agent
        .post('/api/track/create')!
        .attach('files', 'tests/testFiles/testPartialFile.txt', 'partialfile_testPartialFile')
        .field('name', testTrack.name)
        .field('mode', testTrack.mode)
        .field('waveform', testTrack.waveform)
        .expect(201)

      const resGet = await agent.get(`/api/track/${resCreate.body._id}`)!.expect(200)

      expect(resGet.body[0].name).toBe(testTrack.name)
      expect(resGet.body[0].mode).toBe(testTrack.mode)
      expect(resGet.body[0].waveform).toBe(testTrack.waveform)
      expect(resGet.body[0].partialFile.origName).toBe('testPartialFile.txt')
      expect(resGet.body[0].partialFile.fileName).toBeTruthy()
    })

    it("answers for someone else's public track", async () => {
      const track = await someoneElsesTrack(true)

      const res = await agent.get(`/api/track/${track._id}`).expect(200)

      expect(res.body[0].name).toBe('not mine')
    })

    it("answers 404 for someone else's private track, as if it did not exist", async () => {
      const track = await someoneElsesTrack(false)

      const res = await agent.get(`/api/track/${track._id}`)

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ message: 'Track not found.' })
    })
  })

  describe('POST /api/track/create', () => {
    it('should create track if partialfile and necessary fields provided', async () => {
      const testTrack = {
        name: 'test track',
        mode: 'choir',
        waveform: 'sine'
      }
      const res = await agent
        .post('/api/track/create')!
        .attach('files', 'tests/testFiles/testPartialFile.txt', 'partialfile_testPartialFile')
        .field('name', testTrack.name)
        .field('mode', testTrack.mode)
        .field('waveform', testTrack.waveform)
        .expect(201)

      expect(res.body.name).toBe(testTrack.name)
      expect(res.body.mode).toBe(testTrack.mode)
      expect(res.body.waveform).toBe(testTrack.waveform)
      expect(res.body.partialFile.origName).toBe('testPartialFile.txt')
    })

    it('keeps the uploaded files in the uploads folder the test settings name', async () => {
      const testUploads = dotenv.parse(fs.readFileSync('.env.test')).UPLOADS_DIR

      const res = await agent
        .post('/api/track/create')
        .attach('files', 'tests/testFiles/testPartialFile.txt', 'partialfile_testPartialFile')
        .field('name', 'test track')
        .field('mode', 'choir')
        .field('waveform', 'sine')
        .expect(201)

      expect(fs.existsSync(path.join(testUploads, res.body.partialFile.fileName))).toBe(true)
    })

    it('reads a partials file whose name contains another kind of part name as the partials file only', async () => {
      const res = await agent
        .post('/api/track/create')
        .attach('files', 'tests/testFiles/testPartialFile.txt', 'partialfile_my_ttsfile_take')
        .field('name', 'test track')
        .field('mode', 'choir')
        .field('waveform', 'sine')
        .expect(201)

      expect(res.body.partialFile.origName).toBe('my_ttsfile_take.txt')
      expect(res.body.ttsFiles).toEqual([])
    })

    it('keeps a TTS file name that contains underscores whole', async () => {
      const res = await agent
        .post('/api/track/create')
        .attach('files', 'tests/testFiles/testSrtFile.txt', 'ttsfile_1_de-DE_my_take')
        .field('name', 'test track')
        .field('mode', 'choir')
        .field('waveform', 'sine')
        .expect(201)

      expect(res.body.ttsFiles).toEqual([expect.objectContaining({ voice: '1', lang: 'de-DE', origName: 'my_take.txt' })])
    })

    it('rejects a file part whose name says neither partials, MIDI nor TTS', async () => {
      const res = await agent
        .post('/api/track/create')
        .attach('files', 'tests/testFiles/testPartialFile.txt', 'partialfile_testPartialFile')
        .attach('files', 'tests/testFiles/testSrtFile.txt', 'subtitles_0_en-US_take')
        .field('name', 'test track')
        .field('mode', 'choir')
        .field('waveform', 'sine')
        .expect(400)

      expect(res.body.message).toBe('File "subtitles_0_en-US_take" is not named as a partials, MIDI or TTS file.')
    })

    it('should create track if TTS .srt file and necessary fields provided', async () => {
      const testTrack = {
        name: 'test track',
        mode: 'choir',
        waveform: 'sine'
      }

      const res = await agent
        .post('/api/track/create')!
        .attach('files', 'tests/testFiles/testSrtFile.srt', 'ttsfile_0_en-US_testSrtFile')
        .field('name', testTrack.name)
        .field('mode', testTrack.mode)
        .field('waveform', testTrack.waveform)
        .expect(201)

      expect(res.body.name).toBe(testTrack.name)
      expect(res.body.mode).toBe(testTrack.mode)
      expect(res.body.waveform).toBe(testTrack.waveform)
      expect(res.body.ttsFiles[0].origName).toBe('testSrtFile.txt')
      expect(res.body.ttsFiles[0].voice).toBe('0')
      expect(res.body.ttsFiles[0].lang).toBe('en-US')
    })

    it('should create track if TTS .txt file and necessary fields provided', async () => {
      const testTrack = {
        name: 'test track',
        mode: 'choir',
        waveform: 'sine'
      }

      const res = await agent
        .post('/api/track/create')
        .attach('files', 'tests/testFiles/testSrtFile.txt', 'ttsfile_0_en-US_testSrtFile')
        .field('name', testTrack.name)
        .field('mode', testTrack.mode)
        .field('waveform', testTrack.waveform)
        .expect(201)

      expect(res.body.name).toBe(testTrack.name)
      expect(res.body.mode).toBe(testTrack.mode)
      expect(res.body.waveform).toBe(testTrack.waveform)
      expect(res.body.ttsFiles[0].origName).toBe('testSrtFile.txt')
    })

    it('should not create track if no name provided', async () => {
      const res = await agent
        .post('/api/track/create')
        .attach('files', 'tests/testFiles/testPartialFile.txt', 'partialfile-testPartialFile')
        .expect(400)
    })

    it('rejects a track name that is not one piece of text', async () => {
      const res = await agent
        .post('/api/track/create')
        .attach('files', 'tests/testFiles/testPartialFile.txt', 'partialfile_testPartialFile')
        .field('name[first]', 'test track')
        .field('mode', 'choir')
        .field('waveform', 'sine')
        .expect(400)

      expect(res.body.message).toBe('Track name must be text.')
    })

    it('should not create track if no files provided', async () => {
      const track = {
        name: 'test track'
      }

      const res = await agent.post('/api/track/create').send(track).expect(400)
    })

    it('should not create track if no mode provided', async () => {
      const res = await agent
        .post('/api/track/create')
        .attach('files', 'tests/testFiles/testPartialFile.txt', 'partialfile-testPartialFile')
        .field('name', 'test track')
        .expect(400)
    })

    it('should not create track if no waveform provided', async () => {
      const res = await agent
        .post('/api/track/create')
        .attach('files', 'tests/testFiles/testPartialFile.txt', 'partialfile-testPartialFile')
        .field('name', 'test track')
        .field('mode', 'choir')
        .expect(400)
    })

    const createWithTtsRate = (ttsRate: string) =>
      agent
        .post('/api/track/create')
        .attach('files', 'tests/testFiles/testPartialFile.txt', 'partialfile_testPartialFile')
        .field('name', 'test track')
        .field('mode', 'choir')
        .field('waveform', 'sine')
        .field('ttsRate', ttsRate)

    it('should store the TTS rate as a number rounded to one decimal', async () => {
      expect((await createWithTtsRate('1.0').expect(201)).body.ttsRate).toBe(1)
      expect((await createWithTtsRate('0.30000000000000004').expect(201)).body.ttsRate).toBe(0.3)
    })

    it('should not create track if the TTS rate is not a number or outside 0.2 to 1.5', async () => {
      await createWithTtsRate('fast').expect(400)
      await createWithTtsRate('0.1').expect(400)
      await createWithTtsRate('1.7').expect(400)
    })
  })

  describe('POST /api/track/create with one MIDI file per voice', () => {
    const uploadsDir = () => path.join(process.cwd(), process.env.UPLOADS_DIR ?? '')

    /** A one-voice MIDI file with notes at 120 bpm (960 ticks a second). */
    const midiFile = (notes: { tick: number; length: number; pitch: number }[]) => {
      const events: MidiEvent[] = []
      const timed = notes
        .flatMap((note): { tick: number; event: MidiEvent }[] => [
          { tick: note.tick, event: { deltaTime: 0, type: 'noteOn', channel: 0, noteNumber: note.pitch, velocity: 60 } },
          {
            tick: note.tick + note.length,
            event: { deltaTime: 0, type: 'noteOff', channel: 0, noteNumber: note.pitch, velocity: 64 }
          }
        ])
        .sort((a, b) => a.tick - b.tick || Number(a.event.type === 'noteOn') - Number(b.event.type === 'noteOn'))
      let previousTick = 0
      for (const { tick, event } of timed) {
        events.push({ ...event, deltaTime: tick - previousTick })
        previousTick = tick
      }
      events.push({ deltaTime: 0, type: 'endOfTrack', meta: true })
      return Buffer.from(writeMidi({ header: { format: 0, numTracks: 1, ticksPerBeat: 480 }, tracks: [events] }))
    }

    const oneNote = () => midiFile([{ tick: 0, length: 960, pitch: 60 }])

    /**
     * Starts recording where the upload route stores each file of the requests that follow, and
     * returns a function that lists those paths. multer writes every upload through
     * fs.createWriteStream, so the recording is exact. A test judges only its own uploads this way:
     * other test files store and delete uploads in the same folder at the same time, so listing the
     * folder would read theirs too.
     */
    const recordStoredUploads = () => {
      const writes = vi.spyOn(fs, 'createWriteStream')
      return () =>
        writes.mock.calls.map(([file]) => path.resolve(String(file))).filter((file) => path.dirname(file) === uploadsDir())
    }

    /** The stored uploads that are still in the uploads folder. */
    const leftover = (stored: string[]) => stored.filter((file) => fs.existsSync(file))

    const create = (mode = 'choir') =>
      agent.post('/api/track/create').field('name', 'test track').field('mode', mode).field('waveform', 'sine')

    it('stores the frames built from the MIDI files as the partials file, and keeps no MIDI file', async () => {
      const stored = recordStoredUploads()
      const soprano = oneNote()
      const alto = oneNote()

      const res = await create()
        .attach('files', soprano, 'midifile_0_soprano')
        .attach('files', alto, 'midifile_1_alto_take_2')
        .expect(201)

      expect(res.body.partialFile.origName).toBe('test track_frames.txt')
      expect(res.body.partialsCount).toBe(2)
      const frames = fs.readFileSync(path.join(uploadsDir(), res.body.partialFile.fileName), 'utf-8')
      expect(frames.split('\n').slice(0, 3)).toEqual([
        'par-text-frame-format',
        'point-type index frequency amplitude',
        'partials-count 2'
      ])
      expect(stored()).toHaveLength(2)
      expect(leftover(stored())).toEqual([])
    })

    it('reads a MIDI file whose name contains another kind of part name as a MIDI file only', async () => {
      const midi = oneNote()

      const res = await create().attach('files', midi, 'midifile_0_my_ttsfile_take.mid').expect(201)

      expect(res.body.partialsCount).toBe(1)
      expect(res.body.ttsFiles).toEqual([])
    })

    it('deletes each upload once when a voice is rejected', async () => {
      const unlinked: string[] = []
      const unlink = fs.unlinkSync
      vi.spyOn(fs, 'unlinkSync').mockImplementation((file) => {
        unlinked.push(String(file))
        unlink(file)
      })
      const overlapping = midiFile([
        { tick: 0, length: 960, pitch: 60 },
        { tick: 480, length: 960, pitch: 62 }
      ])

      await create().attach('files', oneNote(), 'midifile_0_soprano').attach('files', overlapping, 'midifile_1_alto').expect(400)

      expect(unlinked.length).toBeGreaterThanOrEqual(2)
      expect(new Set(unlinked).size).toBe(unlinked.length)
    })

    it('builds the frames of the example MIDI file', async () => {
      const res = await create()
        .attach('files', 'tests/testFiles/MidiTest_Sadiss2026.mid', 'midifile_0_MidiTest_Sadiss2026')
        .expect(201)

      expect(res.body.partialsCount).toBe(1)
      expect(res.body.trackLengthInChunks).toBe(8)
    })

    it('rejects a partials file together with MIDI files', async () => {
      const stored = recordStoredUploads()
      const midi = oneNote()

      const res = await create()
        .attach('files', 'tests/testFiles/testPartialFile.txt', 'partialfile_testPartialFile')
        .attach('files', midi, 'midifile_0_soprano')
        .expect(400)

      expect(res.body.message).toBe('A track takes either a partials file or MIDI files, not both.')
      expect(stored()).toHaveLength(2)
      expect(leftover(stored())).toEqual([])
    })

    it('rejects MIDI files outside choir mode', async () => {
      const stored = recordStoredUploads()
      const midi = oneNote()

      const res = await create('nonChoir').attach('files', midi, 'midifile_0_soprano').expect(400)

      expect(res.body.message).toBe('MIDI files can only be used in choir mode.')
      expect(stored()).toHaveLength(1)
      expect(leftover(stored())).toEqual([])
    })

    it('rejects MIDI files that leave a voice out', async () => {
      const stored = recordStoredUploads()
      const first = oneNote()
      const third = oneNote()

      const res = await create()
        .attach('files', first, 'midifile_0_soprano')
        .attach('files', third, 'midifile_2_tenor')
        .expect(400)

      expect(res.body.message).toBe('MIDI file missing for voice 2.')
      expect(stored()).toHaveLength(2)
      expect(leftover(stored())).toEqual([])
    })

    it('rejects two MIDI files for one voice', async () => {
      const stored = recordStoredUploads()
      const first = oneNote()
      const second = oneNote()

      const res = await create()
        .attach('files', first, 'midifile_0_soprano')
        .attach('files', second, 'midifile_0_alto')
        .expect(400)

      expect(res.body.message).toBe('More than one MIDI file for voice 1.')
      expect(stored()).toHaveLength(2)
      expect(leftover(stored())).toEqual([])
    })

    it('rejects a track name sent twice, and keeps none of the uploads', async () => {
      const stored = recordStoredUploads()
      const midi = oneNote()

      const res = await create()
        .field('name', 'second name')
        .attach('files', midi, 'midifile_0_soprano')
        .timeout(3000)
        .expect(400)

      expect(res.body.message).toBe('Track name must be text.')
      expect(stored()).toHaveLength(1)
      expect(leftover(stored())).toEqual([])
    })

    it('rejects a voice with overlapping notes, and keeps none of the uploads', async () => {
      const stored = recordStoredUploads()
      const overlapping = midiFile([
        { tick: 0, length: 960, pitch: 60 },
        { tick: 480, length: 960, pitch: 62 }
      ])
      const fine = oneNote()

      const res = await create()
        .attach('files', fine, 'midifile_0_soprano')
        .attach('files', overlapping, 'midifile_1_alto')
        .expect(400)

      expect(res.body.message).toBe('Voice file "alto": notes overlap at 0.500 s.')
      expect(stored()).toHaveLength(2)
      expect(leftover(stored())).toEqual([])
      expect(await Track.countDocuments()).toBe(0)
    })
  })

  describe('POST /api/track/edit/:id', () => {
    // it('should edit partial+tts track if partialfile, srt file and necessary fields provided', async () => {
    //   const trackId = await createTestTrack('partialsAndTts')
    //   const resEdit = await agent
    //     .post(`/api/track/edit/${trackId}`)
    //     .attach('files', 'tests/testFiles/testPartialFile2.txt', 'partialfile_testPartialFile2')
    //     .attach('files', 'tests/testFiles/testSrtFile.txt', 'ttsfile_1_de-DE_testSrtFile')
    //     .field('name', 'test track edited')
    //     .field('mode', 'nonChoir')
    //     .field('waveform', 'square')
    //     .expect(200)

    //   expect(resEdit.body.name).toBe('test track edited')
    //   expect(resEdit.body.mode).toBe('nonChoir')
    //   expect(resEdit.body.waveform).toBe('square')
    //   expect(resEdit.body.partialFile.origName).toBe('testPartialFile2.txt')
    //   expect(resEdit.body.ttsFiles[0].origName).toBe('testSrtFile.txt')

    //   const resGet = await agent.get(`/api/track/${trackId}`).expect(200)
    //   expect(resGet.body[0].name).toBe('test track edited')
    //   expect(resGet.body[0].mode).toBe('nonChoir')
    //   expect(resGet.body[0].waveform).toBe('square')
    //   expect(resGet.body[0].partialFile.origName).toBe('testPartialFile2.txt')
    //   expect(resGet.body[0].ttsFiles[0].origName).toBe('testSrtFile.txt')
    //   expect(resGet.body[0].ttsFiles[0].voice).toBe('1')
    //   expect(resGet.body[0].ttsFiles[0].lang).toBe('de-DE')
    // })

    // it('should edit partial track to partial+tts track if srt file and necessary fields provided', async () => {
    //   const trackId = await createTestTrack('partials')
    //   const resEdit = await agent
    //     .post(`/api/track/edit/${trackId}`)
    //     .attach('files', 'tests/testFiles/testSrtFile.txt', 'ttsfile_0_en-US_testSrtFile')
    //     .field('name', 'test track edited')
    //     .field('mode', 'nonChoir')
    //     .field('waveform', 'square')
    //     .expect(200)

    //   expect(resEdit.body.name).toBe('test track edited')
    //   expect(resEdit.body.mode).toBe('nonChoir')
    //   expect(resEdit.body.waveform).toBe('square')
    //   expect(resEdit.body.partialFile.origName).toBe('testPartialFile.txt')
    //   expect(resEdit.body.ttsFiles[0].origName).toBe('testSrtFile.txt')

    //   const resGet = await agent.get(`/api/track/${trackId}`).expect(200)
    //   expect(resGet.body[0].name).toBe('test track edited')
    //   expect(resGet.body[0].mode).toBe('nonChoir')
    //   expect(resGet.body[0].waveform).toBe('square')
    //   expect(resEdit.body.partialFile.origName).toBe('testPartialFile.txt')
    //   expect(resGet.body[0].ttsFiles[0].origName).toBe('testSrtFile.txt')
    // })

    // it('should edit partial track to partial+tts track if partial file and necessary fields provided', async () => {
    //   const trackId = await createTestTrack('tts')
    //   const resEdit = await agent
    //     .post(`/api/track/edit/${trackId}`)!
    //     .attach('files', 'tests/testFiles/testPartialFile2.txt', 'partialfile_testPartialFile2')
    //     .field('name', 'test track edited')
    //     .field('waveform', 'square')
    //     .expect(200)

    //   expect(resEdit.body.name).toBe('test track edited')
    //   expect(resEdit.body.mode).toBe('choir')
    //   expect(resEdit.body.waveform).toBe('square')
    //   expect(resEdit.body.partialFile.origName).toBe('testPartialFile2.txt')
    //   expect(resEdit.body.ttsFiles[0].origName).toBe('testSrtFile.txt')

    //   const resGet = await agent.get(`/api/track/${trackId}`).expect(200)
    //   expect(resGet.body[0].name).toBe('test track edited')
    //   expect(resGet.body[0].mode).toBe('choir')
    //   expect(resGet.body[0].waveform).toBe('square')
    //   expect(resEdit.body.partialFile.origName).toBe('testPartialFile2.txt')
    //   expect(resGet.body[0].ttsFiles[0].origName).toBe('testSrtFile.txt')
    // })

    // it('should add tts file to existing tts files', async () => {
    //   const trackId = await createTestTrack('tts')
    //   const resEdit = await agent
    //     .post(`/api/track/edit/${trackId}`)
    //     .attach('files', 'tests/testFiles/testSrtFile.txt', 'ttsfile_0_en-US_testSrtFile')
    //     .attach('files', 'tests/testFiles/testSrtFile.txt', 'ttsfile_1_de-DE_testSrtFile')
    //     .expect(200)

    //   const resGet = await agent.get(`/api/track/${trackId}`).expect(200)
    //   expect(resGet.body[0].ttsFiles[0].origName).toBe('testSrtFile.txt')
    //   expect(resGet.body[0].ttsFiles[0].voice).toBe('0')
    //   expect(resGet.body[0].ttsFiles[0].lang).toBe('en-US')
    //   expect(resGet.body[0].ttsFiles[1].origName).toBe('testSrtFile.txt')
    //   expect(resGet.body[0].ttsFiles[1].voice).toBe('1')
    //   expect(resGet.body[0].ttsFiles[1].lang).toBe('de-DE')
    // })

    it('should return 403 if user is not owner of track', async () => {
      // Create track with different user
      const track = await new Track({
        name: 'test track',
        mode: 'choir',
        waveform: 'sine',
        creator: generateMockId(),
        isPublic: true
      }).save()

      await agent.post(`/api/track/edit/${track._id}`).field('name', 'test track edited').expect(403)
    })

    it('should return 404 if track not found', async () => {
      const nonExistantTrackId = generateMockId()
      await agent.post(`/api/track/edit/${nonExistantTrackId}`).expect(404)
    })

    it('should return 400 if invalid track id provided', async () => {
      await agent.post(`/api/track/edit/invalidId`).expect(400)
    })

    it('should edit all non-file fields if they are provided', async () => {
      const track = await createTestTrack('tts')
      const resEdit = await agent
        .post(`/api/track/edit/${track._id}`)!
        .field('name', 'test track edited')
        .field('mode', 'nonChoir')
        .field('waveform', 'square')
        .field('isPublic', false)
        .field('ttsRate', '0.5')
        .expect(200)

      expect(resEdit.body.name).toBe('test track edited')
      expect(resEdit.body.mode).toBe('nonChoir')
      expect(resEdit.body.waveform).toBe('square')
      expect(resEdit.body.isPublic).toBe(false)
      expect(resEdit.body.ttsRate).toBe(0.5)
    })

    it('should leave fields the edit form does not send unchanged', async () => {
      const track = await createTestTrack('partialsAndTts')
      const before = await Track.findById(track._id).lean()

      await agent
        .post(`/api/track/edit/${track._id}`)
        .send({
          name: 'test track edited',
          creator: generateMockId(),
          deleted: true,
          chunkFileName: 'other-chunks',
          partialFile: null,
          ttsFiles: {}
        })
        .expect(200)

      const after = await Track.findById(track._id).lean()
      expect(after!.name).toBe('test track edited')
      expect(after!.creator.toString()).toBe(mockUser.id)
      expect(after!.deleted).toBe(before!.deleted)
      expect(after!.chunkFileName).toBe(before!.chunkFileName)
      expect(after!.partialFile).toEqual(before!.partialFile)
      expect(after!.ttsFiles).toEqual(before!.ttsFiles)
    })

    describe('a public performance holds only public tracks', () => {
      const addToPerformance = (trackId: unknown, performanceId: unknown) =>
        agent
          .post('/api/add-tracks-to-performance')
          .send({ trackIds: [trackId], performanceId })
          .expect(201)

      it('should refuse to make a track private while a public performance holds it, naming who to ask, and store nothing', async () => {
        const track = await createTestTrack('partials')
        const bea = await User.create({ username: 'Bea', email: 'bea@example.com', password: 'not used' })
        const performance = await SadissPerformance.create({ name: 'Open Air', isPublic: true, creator: bea._id })
        await TrackPerformance.create({ track: track._id, performance: performance._id, sortOrder: 1, startTime: 0 })

        const res = await agent.post(`/api/track/edit/${track._id}`).field('name', 'renamed').field('isPublic', false).expect(400)

        expect(res.body.message).toContain('Open Air (owner Bea)')
        expect(res.body.message).toContain('make it private or remove the track from it')
        const stored = await Track.findById(track._id).lean()
        expect(stored!.isPublic).toBe(true)
        expect(stored!.name).toBe('test track')
      })

      it('should make a track private that only private performances hold', async () => {
        const track = await createTestTrack('partials')
        await addToPerformance(track._id, await createTestPerformance(false))

        const res = await agent.post(`/api/track/edit/${track._id}`).field('isPublic', false).expect(200)

        expect(res.body.isPublic).toBe(false)
      })

      it('should make a track private once it is removed from the public performance', async () => {
        const track = await createTestTrack('partials')
        const added = await addToPerformance(track._id, await createTestPerformance(true))
        await agent
          .post('/api/track-performance/delete')
          .send({ trackPerformanceId: added.body.trackPerformances[0]._id })
          .expect(200)

        await agent.post(`/api/track/edit/${track._id}`).field('isPublic', false).expect(200)
      })

      it('should edit other fields of a private track that stored data already has in a public performance', async () => {
        const track = await createTestTrack('partials')
        await addToPerformance(track._id, await createTestPerformance(true))
        await Track.findByIdAndUpdate(track._id, { isPublic: false })

        await agent.post(`/api/track/edit/${track._id}`).field('name', 'renamed').field('isPublic', false).expect(200)
      })

      it("should answer a non-boolean isPublic with the field's own validation error, not the rule", async () => {
        const track = await createTestTrack('partials')
        await addToPerformance(track._id, await createTestPerformance(true))

        const res = await agent.post(`/api/track/edit/${track._id}`).send({ isPublic: null }).expect(400)

        expect(res.body.message).toBe('Say whether the track is public or private.')
        expect((await Track.findById(track._id).lean())!.isPublic).toBe(true)
      })

      it('should answer 500 without internal text when the rule cannot read the database', async () => {
        const track = await createTestTrack('partials')
        await addToPerformance(track._id, await createTestPerformance(true))
        vi.spyOn(TrackPerformance, 'distinct').mockImplementationOnce(() => {
          throw new Error('connection to the database was lost')
        })

        const res = await agent.post(`/api/track/edit/${track._id}`).send({ isPublic: false }).expect(500)

        expect(res.body.message).toBe('An unexpected error occurred.')
        expect((await Track.findById(track._id).lean())!.isPublic).toBe(true)
      })

      it('should show every reason an edit is refused, the TTS rate and the rule alike', async () => {
        const track = await createTestTrack('partials')
        await addToPerformance(track._id, await createTestPerformance(true))

        const res = await agent.post(`/api/track/edit/${track._id}`).field('ttsRate', '1.7').field('isPublic', false).expect(400)

        expect(res.body.message).toContain('TTS rate must be a number from 0.2 to 1.5.')
        expect(res.body.message).toContain('A public performance can hold only public tracks')
      })

      it('should edit other fields of a public track in a public performance', async () => {
        const track = await createTestTrack('partials')
        await addToPerformance(track._id, await createTestPerformance(true))

        const res = await agent.post(`/api/track/edit/${track._id}`).field('name', 'renamed').field('isPublic', true).expect(200)

        expect(res.body.name).toBe('renamed')
      })
    })

    it('should not edit track if the TTS rate is not a number or outside 0.2 to 1.5', async () => {
      const track = await createTestTrack('tts')
      for (const ttsRate of ['fast', '1.7']) {
        const res = await agent.post(`/api/track/edit/${track._id}`).field('ttsRate', ttsRate).expect(400)
        expect(res.body.message).toBe('TTS rate must be a number from 0.2 to 1.5.')
      }
    })

    it('should refuse an empty track name with a message for people', async () => {
      const track = await createTestTrack('tts')

      const res = await agent.post(`/api/track/edit/${track._id}`).send({ name: '' }).expect(400)

      expect(res.body.message).toBe('Track name is required.')
    })

    it('should refuse a value of the wrong type with a short message naming the field', async () => {
      const track = await createTestTrack('tts')

      const res = await agent.post(`/api/track/edit/${track._id}`).send({ isPublic: 'maybe' }).expect(400)

      expect(res.body.message).toBe('isPublic has an invalid value.')
    })

    it('should refuse an invalid track id with a message', async () => {
      const res = await agent.post('/api/track/edit/123').send({ name: 'renamed' }).expect(400)

      expect(res.body.message).toBe('Invalid trackId provided.')
    })

    // TODO: This test times out most of the time. I've also seen it pass.
    // I might be doing something wrong. Could also to do with concurrency maybe? Can't figure it out atm.
    // it('should return 500 and error message if saving the edited fails', async () => {
    //   const trackId = await createTestTrack('tts')

    //   vi.spyOn(Track.prototype, 'save').mockRejectedValueOnce(new Error('Save failed'))

    //   const res = await agent.post(`/api/track/edit/${trackId}`).expect(500)
    //   expect(res.body.error).toBe('Save failed')
    // })

    it('should return a 500 error if there is a server error', async () => {
      const track = await createTestTrack('tts')

      vi.spyOn(Track.prototype, 'save').mockImplementationOnce(() => {
        throw new Error()
      })

      const res = await agent.post(`/api/track/edit/${track._id}`).expect(500)
      expect(res.body).toEqual({ message: 'An unexpected error occurred.' })
    })
  })

  describe('POST /api/track/delete/:id', () => {
    it('should soft delete track and trackperformance (if any) if track found', async () => {
      const { performanceId, tracks, trackPerformances } = await createTestTrackPerformance()

      // Check that trackperformance exists
      let performanceWithTracksResGet = await agent.get(`/api/performance/${performanceId}/with-tracks`).expect(200)
      expect(performanceWithTracksResGet.body.performance.tracks.length).toBe(1)

      // Delete track
      const resDelete = await agent.post(`/api/track/delete/${tracks[0]._id}`).expect(200)
      expect(resDelete.body.message).toBe('Track deleted')

      // Check that track is no longer in response when getting tracks
      const trackResGet = await agent.get(`/api/track/${tracks[0]._id}`).expect(404)
      expect(trackResGet.body.message).toBe('Track not found.')

      // Check that track is still in DB, with correct deletion related fields
      const trackInDb = await Track.findById(tracks[0]._id)
      expect(trackInDb!.deleted).toBe(true)
      expect(trackInDb!.deletedAt).toBeTruthy()
      expect(trackInDb!.deletedBy.toString()).toBe(mockUser.id)

      // Check that track is no longer in response when getting performance with tracks
      performanceWithTracksResGet = await agent.get(`/api/performance/${performanceId}/with-tracks`).expect(200)
      expect(performanceWithTracksResGet.body.performance.tracks.includes(tracks[0]._id)).toBe(false)

      // Check that trackperformance is still in DB with correct deletion related fields
      const trackPerformanceInDb = await TrackPerformance.findById(trackPerformances[0]._id)
      expect(trackPerformanceInDb!.deleted).toBe(true)
      expect(trackPerformanceInDb!.deletedAt).toBeTruthy()
      expect(trackPerformanceInDb!.deletedBy.toString()).toBe(mockUser.id)
    })

    it('should return 404 if track not found', async () => {
      const nonExistantTrackId = generateMockId()
      const resDelete = await agent.post(`/api/track/delete/${nonExistantTrackId}`).expect(404)
      expect(resDelete.body.message).toBe('Track not found.')
    })

    it('should return 500 if trackperformance delete fails', async () => {
      const mockFindById = vi.fn().mockImplementationOnce(() => {
        throw new Error('Server error')
      })

      vi.spyOn(Track, 'findOne').mockImplementationOnce(mockFindById)

      const resDelete = await agent.post(`/api/track/delete/${generateMockId()}`).expect(500)
      expect(resDelete.body).toEqual({ message: 'An unexpected error occurred.' })
    })
  })

  describe('POST /api/track/load', () => {
    it('should return 400 if no or invalid trackId provided', async () => {
      const performanceId = await createTestPerformance()
      const res = await agent.post(`/api/track/load`).send({ performanceId }).expect(400)
      expect(res.body.message).toBe('Invalid trackId provided.')
    })

    it('should return 400 if no performanceId provided', async () => {
      const res = await agent.post(`/api/track/load`).send({ trackId: generateMockId() }).expect(400)
      expect(res.body).toEqual({ message: 'Invalid performanceId provided.' })
    })

    it('should return 400 if invalid trackId provided', async () => {
      const performanceId = await createTestPerformance()
      const res = await agent.post(`/api/track/load`).send({ trackId: 'invalidId', performanceId }).expect(400)
      expect(res.body.message).toBe('Invalid trackId provided.')
    })

    it('should return 400 if invalid performanceId provided', async () => {
      const res = await agent.post(`/api/track/load`).send({ trackId: generateMockId(), performanceId: 'invalidId' }).expect(400)
      expect(res.body).toEqual({ message: 'Invalid performanceId provided.' })
    })

    it('should return 404 if track not found', async () => {
      const performanceId = await createTestPerformance()
      const res = await agent.post(`/api/track/load`).send({ trackId: generateMockId(), performanceId }).expect(404)
      expect(res.body.message).toBe('Track not found in this performance.')
    })

    it('should return 404 if performance not found', async () => {
      const res = await agent
        .post(`/api/track/load`)
        .send({ trackId: generateMockId(), performanceId: generateMockId() })
        .expect(404)
      expect(res.body).toEqual({ message: 'Performance not found.' })
    })

    it('should return 200 and trackLengthInChunks if track found and performance activePerformance created', async () => {
      const { tracks, performanceId } = await createTestTrackPerformance()

      const res = await agent.post(`/api/track/load`).send({ trackId: tracks[0]._id, performanceId }).expect(200)
      expect(res.body.trackLengthInChunks).toBeTruthy()
    })
  })

  describe('POST /api/track/start', () => {
    it('should return 200 and a "Track started." message if track successfully started', async () => {
      const { tracks, performanceId } = await createTestTrackPerformance()
      const res = await agent.post(`/api/track/start`).send({ trackId: tracks[0]._id, performanceId }).expect(200)
      expect(res.body.data).toBe('Track started.')
    })

    it('should return 200 and a "Track already running." message if track already running', async () => {
      const { tracks, performanceId } = await createTestTrackPerformance()
      await agent.post(`/api/track/start`).send({ trackId: tracks[0]._id, performanceId }).expect(200)
      const res = await agent.post(`/api/track/start`).send({ trackId: tracks[0]._id, performanceId }).expect(200)
      expect(res.body.data).toBe('Track already running.')
    })
  })

  // Someone else's public performance can be seen but not played: 403. Their private
  // one cannot be seen, so it is answered as if it did not exist: 404.
  describe.each([
    { kind: 'public', isPublic: true, status: 403, body: { message: 'Only its creator may change this performance.' } },
    { kind: 'private', isPublic: false, status: 404, body: { message: 'Performance not found.' } }
  ])("playback of someone else's $kind performance", ({ isPublic, status, body }) => {
    /** A performance another account created, with one track in it. */
    const someoneElsesTrackPerformance = async () => {
      const performance = await SadissPerformance.create({ name: 'not mine', creator: generateMockId(), isPublic })
      const track = await createTestTrack()
      await TrackPerformance.create({ track: track._id, performance: performance._id, sortOrder: 1, startTime: 0 })
      return { trackId: track._id, performanceId: performance._id }
    }

    it(`cannot be loaded: ${status}`, async () => {
      const { trackId, performanceId } = await someoneElsesTrackPerformance()

      const res = await agent.post('/api/track/load').send({ trackId, performanceId })

      expect(res.status).toBe(status)
      expect(res.body).toEqual(body)
    })

    it(`cannot be started: ${status}`, async () => {
      const { trackId, performanceId } = await someoneElsesTrackPerformance()

      const res = await agent.post('/api/track/start').send({ trackId, performanceId })

      expect(res.status).toBe(status)
      expect(res.body).toEqual(body)
      expect(getSession(performanceId)).toBeUndefined()
    })

    it(`cannot be stopped: ${status}`, async () => {
      const { trackId, performanceId } = await someoneElsesTrackPerformance()
      startSession(
        // Started directly: through the API only the performance's creator may start it.
        await createSession(
          performanceId,
          {
            track: (await Track.findById(trackId))!,
            trackPerformance: (await TrackPerformance.findOne({ track: trackId, performance: performanceId }))!
          },
          false
        ),
        Date.now() / 1000,
        global.testWss
      )

      try {
        const res = await agent.post('/api/track/stop').send({ performanceId })

        expect(res.status).toBe(status)
        expect(res.body).toEqual(body)
        expect(getSession(performanceId)?.isRunning()).toBe(true)
      } finally {
        stopSession(performanceId)
      }
    })
  })

  // Someone else's public track can be seen but not changed: 403. Their private one
  // cannot be seen, so it is answered as if it did not exist: 404.
  describe.each([
    { kind: 'public', isPublic: true, status: 403, body: { message: 'Only its creator may change this track.' } },
    { kind: 'private', isPublic: false, status: 404, body: { message: 'Track not found.' } }
  ])("someone else's $kind track", ({ isPublic, status, body }) => {
    it(`cannot be edited: ${status}`, async () => {
      const track = await someoneElsesTrack(isPublic)

      const res = await agent.post(`/api/track/edit/${track._id}`).send({ name: 'renamed' })

      expect(res.status).toBe(status)
      expect(res.body).toEqual(body)
      expect((await Track.findById(track._id))!.name).toBe('not mine')
    })

    it(`cannot be deleted: ${status}`, async () => {
      const track = await someoneElsesTrack(isPublic)

      const res = await agent.post(`/api/track/delete/${track._id}`)

      expect(res.status).toBe(status)
      expect(res.body).toEqual(body)
      expect((await Track.findById(track._id))!.deleted).toBeUndefined()
    })
  })

  // A number passes mongoose's isValidObjectId but cannot be cast to an ObjectId.
  describe('playback with an id that is not a 24-character hex string', () => {
    it('is refused with 400', async () => {
      const performanceId = await createTestPerformance()
      await agent.post('/api/track/load').send({ trackId: 123, performanceId }).expect(400)
      await agent.post('/api/track/start').send({ trackId: 123, performanceId }).expect(400)
      await agent.post('/api/track/load').send({ trackId: generateMockId(), performanceId: 123 }).expect(400)
      await agent.post('/api/track/start').send({ trackId: generateMockId(), performanceId: 123 }).expect(400)
      await agent.post('/api/track/stop').send({ performanceId: 123 }).expect(400)
    })
  })

  describe('POST /api/track/download/:id', () => {
    it('should return 400 if invalid trackId provided', async () => {
      await agent.get('/api/track/download/invalidId').expect(400)
    })

    it('should return 404 if track not found', async () => {
      const nonExistantTrackId = generateMockId()
      await agent.get(`/api/track/download/${nonExistantTrackId}`).expect(404)
    })

    it("should return 404 for someone else's private track, as if it did not exist", async () => {
      const track = await someoneElsesTrack(false)

      const res = await agent.get(`/api/track/download/${track._id}`)

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ message: 'Track not found.' })
    })

    it('should return 200 and zip file if track found', async () => {
      const track = await createTestTrack()
      const res = await agent.get(`/api/track/download/${track._id}`).expect(200)
      expect(res.header['content-type']).toBe('application/zip')
    })
  })

  describe('POST /api/track/upload-zip', () => {
    it('should return 201 if zip file uploaded successfully', async () => {
      const trackService = await import('../services/trackService')
      const mockUploadTrackFromJson = vi.spyOn(trackService, 'uploadTrackFromJson').mockResolvedValueOnce(true)
      await agent.post('/api/track/upload-zip').attach('file', 'tests/testFiles/testZipFile.zip').expect(201)
      // The upload is made as the caller, with the caller's login cookie.
      expect(mockUploadTrackFromJson).toHaveBeenCalledWith(expect.any(String), expect.any(String), expect.any(String), authCookie)
    })

    it('should return 400 if no file provided', async () => {
      const res = await agent.post('/api/track/upload-zip').expect(400)
      expect(res.body).toEqual({ message: 'No file uploaded.' })
    })
  })

  describe('playback of a track that is no longer in the performance', () => {
    it.each([
      [
        'removed from the performance',
        async (trackPerformanceId: unknown) => {
          await TrackPerformance.updateOne({ _id: trackPerformanceId }, { deleted: true })
        }
      ],
      [
        'deleted',
        async (_: unknown, trackId: unknown) => {
          await Track.updateOne({ _id: trackId }, { deleted: true })
        }
      ]
    ])('cannot be loaded or started once it is %s: 404', async (_, remove) => {
      const { tracks, performanceId, trackPerformances } = await createTestTrackPerformance()
      const trackId = tracks[0]._id
      await remove(trackPerformances[0]._id, trackId)

      const load = await agent.post('/api/track/load').send({ trackId, performanceId })
      const start = await agent.post('/api/track/start').send({ trackId, performanceId })

      expect(load.status).toBe(404)
      expect(load.body).toEqual({ message: 'Track not found in this performance.' })
      expect(start.status).toBe(404)
      expect(start.body).toEqual({ message: 'Track not found in this performance.' })
      expect(getSession(performanceId)).toBeUndefined()
    })
  })

  describe('a failure while listing tracks', () => {
    it('answers 500 with a message', async () => {
      vi.spyOn(Track, 'find').mockImplementationOnce(() => {
        throw new Error('Server error')
      })

      const res = await agent.get('/api/tracks').expect(500)

      expect(res.body).toEqual({ message: 'An unexpected error occurred.' })
    })
  })

  describe('deleting a track', () => {
    it('answers 409 while a performance plays it and deletes nothing, and deletes it once playback stopped', async () => {
      const { tracks, performanceId, trackPerformances } = await createTestTrackPerformance()
      const trackId = tracks[0]._id
      await agent.post('/api/track/start').send({ trackId, performanceId }).expect(200)

      try {
        const res = await agent.post(`/api/track/delete/${trackId}`)

        expect(res.status).toBe(409)
        expect(res.body).toEqual({ message: 'A performance is playing this track. Try again once it has stopped.' })
        expect((await Track.findById(trackId))!.deleted).toBeUndefined()
        expect((await TrackPerformance.findById(trackPerformances[0]._id))!.deleted).toBeUndefined()
      } finally {
        await agent.post('/api/track/stop').send({ performanceId }).expect(200)
      }

      await agent.post(`/api/track/delete/${trackId}`).expect(200)
    })

    it("answers 409 in words that fit its creator while someone else's performance plays it", async () => {
      const { _id: trackId } = await createTestTrack()
      const performance = await SadissPerformance.create({ name: 'not mine', creator: generateMockId(), isPublic: true })
      await TrackPerformance.create({ track: trackId, performance: performance._id, sortOrder: 1, startTime: 0 })
      // Started directly: through the API only the performance's creator may start it.
      startSession(
        await createSession(
          performance._id,
          {
            track: (await Track.findById(trackId))!,
            trackPerformance: (await TrackPerformance.findOne({ track: trackId, performance: performance._id }))!
          },
          false
        ),
        Date.now() / 1000,
        global.testWss
      )

      try {
        const res = await agent.post(`/api/track/delete/${trackId}`)

        expect(res.status).toBe(409)
        expect(res.body).toEqual({ message: 'A performance is playing this track. Try again once it has stopped.' })
        expect((await Track.findById(trackId))!.deleted).toBeUndefined()
      } finally {
        stopSession(performance._id)
      }
    })

    it('keeps when and by whom it was already removed from a performance', async () => {
      const { tracks, trackPerformances } = await createTestTrackPerformance()
      const removedEarlier = new Date('2026-01-01T00:00:00Z')
      await TrackPerformance.updateOne({ _id: trackPerformances[0]._id }, { deleted: true, deletedAt: removedEarlier })

      await agent.post(`/api/track/delete/${tracks[0]._id}`).expect(200)

      expect((await TrackPerformance.findById(trackPerformances[0]._id))!.deletedAt).toEqual(removedEarlier)
    })
  })

  describe('playback of a track the account may not see', () => {
    /** A private performance of the test account holding a track another account created. */
    const withSomeoneElsesTrack = async (isPublic: boolean) => {
      const performanceId = await createTestPerformance(false)
      const track = await someoneElsesTrack(isPublic)
      await TrackPerformance.create({ track: track._id, performance: performanceId, sortOrder: 1, startTime: 0 })
      return { trackId: track._id, performanceId }
    }

    it('is refused with 404 once its creator made it private', async () => {
      const { trackId, performanceId } = await withSomeoneElsesTrack(false)

      const load = await agent.post('/api/track/load').send({ trackId, performanceId })
      const start = await agent.post('/api/track/start').send({ trackId, performanceId })

      expect(load.status).toBe(404)
      expect(load.body).toEqual({ message: 'Track not found in this performance.' })
      expect(start.status).toBe(404)
      expect(getSession(performanceId)).toBeUndefined()
    })

    it('is not what stops a public track of someone else from loading', async () => {
      const { trackId, performanceId } = await withSomeoneElsesTrack(true)

      const res = await agent.post('/api/track/load').send({ trackId, performanceId })

      // The track has no chunk file, so loading fails after the access checks.
      expect(res.status).not.toBe(404)
    })
  })
})

export {}
