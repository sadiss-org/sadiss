import fs from 'fs'
import { MidiData, MidiEvent, writeMidi } from 'midi-file'
import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '../errors'
import { midiToFrames } from '../tools/midiToFrames'

const testFile = (name: string) => `./tests/testFiles/${name}`

const fixtureVoice = () => ({
  name: 'MidiTest_Sadiss2026',
  bytes: fs.readFileSync(testFile('MidiTest_Sadiss2026.mid'))
})

interface FrameLine {
  time: number
  partials: { index: number; freq: number; amp: number }[]
}

/** The header lines and the frames of a frames text. */
const parseFrames = (text: string) => {
  const lines = text.trimEnd().split('\n')
  const dataStart = lines.indexOf('frame-data') + 1
  const frames: FrameLine[] = lines.slice(dataStart).map((line) => {
    const [time, count, ...rest] = line.split(' ').map(Number)
    const partials = []
    for (let i = 0; i < count; i++) {
      partials.push({ index: rest[i * 3], freq: rest[i * 3 + 1], amp: rest[i * 3 + 2] })
    }
    return { time, partials }
  })
  return { header: lines.slice(0, dataStart), frames }
}

const frameAt = (frames: FrameLine[], time: number) => frames.find((frame) => Math.abs(frame.time - time) < 1e-9)

interface Note {
  tick: number
  length: number
  pitch: number
  velocity?: number
}

interface TimedEvent {
  tick: number
  event: MidiEvent
}

const noteEvents = (note: Note): TimedEvent[] => {
  const on: MidiEvent = {
    deltaTime: 0,
    type: 'noteOn',
    channel: 0,
    noteNumber: note.pitch,
    velocity: note.velocity ?? 60
  }
  const off: MidiEvent = { deltaTime: 0, type: 'noteOff', channel: 0, noteNumber: note.pitch, velocity: 64 }
  return [
    { tick: note.tick, event: on },
    { tick: note.tick + note.length, event: off }
  ]
}

/** The events of one track, in file order, with delta times. */
const trackEvents = (notes: Note[], extra: TimedEvent[] = []): MidiEvent[] => {
  const timed = [...extra, ...notes.flatMap(noteEvents)].sort((a, b) => a.tick - b.tick)
  let previousTick = 0
  const events = timed.map(({ tick, event }) => {
    const withDelta = { ...event, deltaTime: tick - previousTick }
    previousTick = tick
    return withDelta
  })
  const endOfTrack: MidiEvent = { deltaTime: 0, type: 'endOfTrack', meta: true }
  return [...events, endOfTrack]
}

const tempo = (tick: number, bpm: number): TimedEvent => {
  const event: MidiEvent = { deltaTime: 0, type: 'setTempo', meta: true, microsecondsPerBeat: 60_000_000 / bpm }
  return { tick, event }
}

const midiBytes = (tracks: MidiEvent[][], format: 0 | 1 = 0, running = false) => {
  const data: MidiData = { header: { format, numTracks: tracks.length, ticksPerBeat: 480 }, tracks }
  return Uint8Array.from(writeMidi(data, { running }))
}

/** One voice file at 120 bpm, 480 ticks per quarter note, so 960 ticks are one second. */
const voice = (name: string, notes: Note[]) => ({ name, bytes: midiBytes([trackEvents(notes, [tempo(0, 120)])]) })

const rejectionOf = (run: () => unknown) => {
  try {
    run()
  } catch (err) {
    expect(err).toBeInstanceOf(InvalidInputError)
    return err instanceof Error ? err.message : ''
  }
  throw new Error('expected a rejection')
}

describe('midiToFrames', () => {
  it('writes the example MIDI file at the times and pitches of the Spear frames file', () => {
    const expected = parseFrames(fs.readFileSync(testFile('MidiTest_Sadiss2026_frames.txt'), 'utf-8'))

    const actual = parseFrames(midiToFrames([fixtureVoice()]))

    expect(actual.header).toEqual(expected.header)
    expect(actual.frames.length).toBe(701)
    actual.frames.forEach((frame, i) => {
      const want = expected.frames[i]
      expect(frame.time).toBe(want.time)
      expect(frame.partials.map((p) => p.index)).toEqual(want.partials.map((p) => p.index))
      frame.partials.forEach((partial, j) => {
        // Spear stores frequencies as 32-bit floats, so they differ in the third decimal place at most.
        expect(Math.abs(partial.freq - want.partials[j].freq)).toBeLessThan(1e-3)
      })
    })
  })

  it('gives every note a fixed envelope in milliseconds rather than fractions of its length', () => {
    const { frames } = parseFrames(midiToFrames([voice('one', [{ tick: 0, length: 960, pitch: 60 }])]))
    const ampAt = (time: number) => frameAt(frames, time)?.partials[0].amp

    expect(ampAt(0)).toBeCloseTo(0.000001, 6)
    expect(ampAt(0.01)).toBeCloseTo(0.0045605, 5)
    expect(ampAt(0.02)).toBeCloseTo(0.00912, 5)
    expect(ampAt(0.06)).toBeCloseTo(0.001148, 5)
    expect(ampAt(0.96)).toBeCloseTo(0.001148, 5)
    expect(ampAt(0.98)).toBeCloseTo(0.0005746, 5)
    expect(ampAt(1)).toBeCloseTo(0.000001, 6)
  })

  it('keeps the attack short on a 30 second note', () => {
    const { frames } = parseFrames(midiToFrames([voice('long', [{ tick: 0, length: 960 * 30, pitch: 60 }])]))

    expect(frameAt(frames, 0.02)?.partials[0].amp).toBeCloseTo(0.00912, 5)
    expect(frameAt(frames, 1)?.partials[0].amp).toBeCloseTo(0.001148, 5)
  })

  it('scales the fixed envelope down to fit a note shorter than it', () => {
    // 48 ticks at 120 bpm and 480 ticks per beat are 50 ms, half the 100 ms envelope.
    const { frames } = parseFrames(midiToFrames([voice('short', [{ tick: 0, length: 48, pitch: 60 }])]))

    expect(frames[frames.length - 1].time).toBeCloseTo(0.05, 6)
    expect(frameAt(frames, 0.01)?.partials[0].amp).toBeCloseTo(0.00912, 5)
    expect(frameAt(frames, 0.03)?.partials[0].amp).toBeCloseTo(0.001148, 5)
    expect(frameAt(frames, 0.04)?.partials[0].amp).toBeCloseTo(0.0005746, 5)
    expect(frameAt(frames, 0.05)?.partials[0].amp).toBeCloseTo(0.000001, 6)
  })

  it('numbers the partials by voice and drops a voice from the frames once its last note has ended', () => {
    const text = midiToFrames([
      voice('soprano', [{ tick: 0, length: 960 * 3, pitch: 72 }]),
      voice('alto', [{ tick: 0, length: 960, pitch: 67 }])
    ])
    const { header, frames } = parseFrames(text)

    expect(header).toContain('partials-count 2')
    expect(header).toContain('frame-count 301')
    expect(frameAt(frames, 0.5)?.partials.map((p) => p.index)).toEqual([0, 1])
    expect(frameAt(frames, 1)?.partials.map((p) => p.index)).toEqual([0, 1])
    expect(frameAt(frames, 1.01)?.partials.map((p) => p.index)).toEqual([0])
    expect(frameAt(frames, 0.5)?.partials[1].freq).toBeCloseTo(391.995436, 5)
  })

  it('leaves a voice out of the frames before its first note', () => {
    const { frames } = parseFrames(
      midiToFrames([
        voice('soprano', [{ tick: 0, length: 960 * 2, pitch: 72 }]),
        voice('alto', [{ tick: 960, length: 960, pitch: 67 }])
      ])
    )

    expect(frameAt(frames, 0.99)?.partials.map((p) => p.index)).toEqual([0])
    expect(frameAt(frames, 1)?.partials.map((p) => p.index)).toEqual([0, 1])
  })

  it('writes a frame without partials while no voice sounds', () => {
    const { frames } = parseFrames(midiToFrames([voice('late', [{ tick: 960, length: 960, pitch: 60 }])]))

    expect(frames[0]).toEqual({ time: 0, partials: [] })
    expect(frameAt(frames, 1)?.partials.length).toBe(1)
  })

  it('times notes through the tempo changes of the file', () => {
    // 120 bpm for two beats (1 s), then 60 bpm: tick 1440 is one more beat, at 2 s.
    const bytes = midiBytes([trackEvents([{ tick: 1440, length: 480, pitch: 60 }], [tempo(0, 120), tempo(960, 60)])])

    const { frames } = parseFrames(midiToFrames([{ name: 'tempo', bytes }]))

    expect(frameAt(frames, 1.99)?.partials).toEqual([])
    expect(frameAt(frames, 2)?.partials.length).toBe(1)
    expect(frames[frames.length - 1].time).toBe(3)
  })

  it('reads a file with a tempo track and one note track, written with running status', () => {
    // Each note ends with a note-on of velocity 0, so every event after the first is a note-on on one
    // channel and is written without its status byte.
    const notes: MidiEvent[] = [
      { deltaTime: 0, type: 'noteOn', channel: 0, noteNumber: 60, velocity: 60 },
      { deltaTime: 480, type: 'noteOn', channel: 0, noteNumber: 60, velocity: 0 },
      { deltaTime: 480, type: 'noteOn', channel: 0, noteNumber: 62, velocity: 60 },
      { deltaTime: 480, type: 'noteOn', channel: 0, noteNumber: 62, velocity: 0 },
      { deltaTime: 0, type: 'endOfTrack', meta: true }
    ]
    const tempoTrack = trackEvents([], [tempo(0, 60)])
    const formatOne = midiBytes([tempoTrack, notes], 1, true)
    expect(formatOne.length).toBeLessThan(midiBytes([tempoTrack, notes], 1, false).length)

    // At 60 bpm a beat (480 ticks) is one second.
    const sameNotesFormatZero = trackEvents(
      [
        { tick: 0, length: 480, pitch: 60 },
        { tick: 960, length: 480, pitch: 62 }
      ],
      [tempo(0, 60)]
    )
    expect(midiToFrames([{ name: 'formatOne', bytes: formatOne }])).toBe(
      midiToFrames([{ name: 'formatZero', bytes: midiBytes([sameNotesFormatZero]) }])
    )
    const { frames } = parseFrames(midiToFrames([{ name: 'formatOne', bytes: formatOne }]))
    expect(frames[frames.length - 1].time).toBe(3)
  })

  it('rejects a voice whose notes overlap, naming the file and the time', () => {
    const message = rejectionOf(() =>
      midiToFrames([
        voice('bass', [
          { tick: 0, length: 960, pitch: 48 },
          { tick: 480, length: 960, pitch: 50 }
        ])
      ])
    )

    expect(message).toBe('Voice file "bass": notes overlap at 0.500 s.')
  })

  it('accepts a note that starts at the tick the previous one ends, whichever comes first in the file', () => {
    const noteOffAfterNoteOn: MidiEvent[] = [
      { deltaTime: 0, type: 'noteOn', channel: 0, noteNumber: 60, velocity: 60 },
      { deltaTime: 960, type: 'noteOn', channel: 0, noteNumber: 62, velocity: 60 },
      { deltaTime: 0, type: 'noteOff', channel: 0, noteNumber: 60, velocity: 64 },
      { deltaTime: 960, type: 'noteOff', channel: 0, noteNumber: 62, velocity: 64 },
      { deltaTime: 0, type: 'endOfTrack', meta: true }
    ]

    const { frames } = parseFrames(midiToFrames([{ name: 'legato', bytes: midiBytes([noteOffAfterNoteOn]) }]))

    expect(frames[frames.length - 1].time).toBe(2)
  })

  it('skips a note of zero length instead of reading it as an overlap', () => {
    const zeroLengthInsideANote: MidiEvent[] = [
      { deltaTime: 0, type: 'noteOn', channel: 0, noteNumber: 60, velocity: 60 },
      { deltaTime: 480, type: 'noteOn', channel: 0, noteNumber: 62, velocity: 60 },
      { deltaTime: 0, type: 'noteOff', channel: 0, noteNumber: 62, velocity: 64 },
      { deltaTime: 480, type: 'noteOff', channel: 0, noteNumber: 60, velocity: 64 },
      { deltaTime: 0, type: 'endOfTrack', meta: true }
    ]

    const withZeroLength = parseFrames(midiToFrames([{ name: 'zero', bytes: midiBytes([zeroLengthInsideANote]) }]))
    const withoutIt = parseFrames(midiToFrames([voice('zero', [{ tick: 0, length: 960, pitch: 60 }])]))

    expect(withZeroLength.frames).toEqual(withoutIt.frames)
  })

  it('skips a zero-length note that is the last one in the file', () => {
    const { frames } = parseFrames(
      midiToFrames([
        voice('zero', [
          { tick: 0, length: 480, pitch: 60 },
          { tick: 960, length: 0, pitch: 62 }
        ])
      ])
    )

    expect(frames[frames.length - 1].time).toBe(0.5)
  })

  it('keeps a note whose start comes after a stray note-off at the same tick', () => {
    const strayNoteOff: MidiEvent[] = [
      { deltaTime: 0, type: 'noteOn', channel: 0, noteNumber: 60, velocity: 60 },
      { deltaTime: 480, type: 'noteOff', channel: 0, noteNumber: 60, velocity: 64 },
      { deltaTime: 480, type: 'noteOff', channel: 0, noteNumber: 62, velocity: 64 },
      { deltaTime: 0, type: 'noteOn', channel: 0, noteNumber: 62, velocity: 60 },
      { deltaTime: 960, type: 'noteOff', channel: 0, noteNumber: 62, velocity: 64 },
      { deltaTime: 0, type: 'endOfTrack', meta: true }
    ]

    const { frames } = parseFrames(midiToFrames([{ name: 'stray', bytes: midiBytes([strayNoteOff]) }]))

    expect(frames[frames.length - 1].time).toBe(2)
    expect(frameAt(frames, 1.5)?.partials[0].freq).toBeCloseTo(293.664768, 5)
  })

  it('ends the note that started first when a pitch starts again before its note-off', () => {
    const sameTick: MidiEvent[] = [
      { deltaTime: 0, type: 'noteOn', channel: 0, noteNumber: 60, velocity: 60 },
      { deltaTime: 960, type: 'noteOn', channel: 0, noteNumber: 60, velocity: 60 },
      { deltaTime: 0, type: 'noteOff', channel: 0, noteNumber: 60, velocity: 64 },
      { deltaTime: 960, type: 'noteOff', channel: 0, noteNumber: 60, velocity: 64 },
      { deltaTime: 0, type: 'endOfTrack', meta: true }
    ]

    const { frames } = parseFrames(midiToFrames([{ name: 'repeat', bytes: midiBytes([sameTick]) }]))

    expect(frames[frames.length - 1].time).toBe(2)
    // The second note has its own attack: 20 ms in, the fade is at its peak.
    expect(frameAt(frames, 1.02)?.partials[0].amp).toBeCloseTo(0.00912, 5)
  })

  it('rejects a voice without notes', () => {
    expect(rejectionOf(() => midiToFrames([voice('empty', [])]))).toBe('Voice file "empty" has no notes.')
  })

  it('rejects a voice with notes in more than one track', () => {
    const bytes = midiBytes(
      [trackEvents([{ tick: 0, length: 960, pitch: 60 }]), trackEvents([{ tick: 960, length: 960, pitch: 62 }])],
      1
    )

    expect(rejectionOf(() => midiToFrames([{ name: 'twoTracks', bytes }]))).toBe(
      'Voice file "twoTracks" has notes in more than one track; one voice takes one track of notes.'
    )
  })

  it('rejects a file that counts time in SMPTE frames', () => {
    const data: MidiData = {
      header: { format: 0, numTracks: 1, framesPerSecond: 25, ticksPerFrame: 40 },
      tracks: [trackEvents([{ tick: 0, length: 960, pitch: 60 }])]
    }

    expect(rejectionOf(() => midiToFrames([{ name: 'smpte', bytes: Uint8Array.from(writeMidi(data)) }]))).toBe(
      'Voice file "smpte" counts time in SMPTE frames; export it with ticks per quarter note.'
    )
  })

  it('rejects a file that has only the start of a MIDI header as not MIDI', () => {
    expect(rejectionOf(() => midiToFrames([{ name: 'cut', bytes: Buffer.from('MThd') }]))).toBe(
      'Voice file "cut" is not a MIDI file.'
    )
  })

  it('rejects a file that is not MIDI', () => {
    expect(rejectionOf(() => midiToFrames([{ name: 'notes', bytes: Buffer.from('not a midi file') }]))).toBe(
      'Voice file "notes" is not a MIDI file.'
    )
  })
})
