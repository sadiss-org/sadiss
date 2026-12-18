import { MidiEvent, parseMidi } from 'midi-file'
import { InvalidInputError } from '../errors'
import { Breakpoint } from '../types/Breakpoint'

/** One voice's MIDI file as uploaded: one monophonic line of notes. */
export interface MidiVoiceFile {
  name: string
  bytes: Uint8Array
}

/** Frames per second, as Spear resamples ("Text - Resampled frames"). */
const FRAMES_PER_SECOND = 100

/** Amplitude written for silence. */
const SILENT = 0.000001

/** Tempo a MIDI file has until its first tempo event: 120 beats per minute. */
const DEFAULT_MICROSECONDS_PER_BEAT = 500000

/**
 * The fade every note gets, in seconds: rise to full, drop to half, hold, fade out. A note shorter
 * than the whole fade gets the same shape squeezed proportionally to fit its length.
 */
const ATTACK_SECONDS = 0.02
const DECAY_SECONDS = 0.04
const RELEASE_SECONDS = 0.04
const SUSTAIN_LEVEL = 0.5
const ENVELOPE_SECONDS = ATTACK_SECONDS + DECAY_SECONDS + RELEASE_SECONDS

interface Note {
  start: number
  end: number
  pitch: number
  velocity: number
}

/**
 * The frames text Spear writes for these voices ("par-text-frame-format"), which `chunk()` reads like
 * an uploaded partials file. The voice at position N becomes partial index N, the choir id that plays it.
 * Throws InvalidInputError, naming the file, for a file that is not MIDI, has no notes or overlapping
 * notes, has notes in more than one track, or counts time in SMPTE frames.
 */
export const midiToFrames = (voices: MidiVoiceFile[]): string => {
  const partials = voices.map((voice) => breakpointsOf(notesOf(voice)))
  return formatFrames(partials)
}

const notesOf = (voice: MidiVoiceFile): Note[] => {
  const reject = (problem: string) => new InvalidInputError(`Voice file "${voice.name}"${problem}`)

  let midi
  try {
    midi = parseMidi(voice.bytes)
  } catch {
    throw reject(' is not a MIDI file.')
  }

  // A file cut off inside its header parses without an error, but without one of the formats MIDI has.
  if (![0, 1, 2].includes(midi.header.format)) {
    throw reject(' is not a MIDI file.')
  }
  const ticksPerBeat = midi.header.ticksPerBeat
  if (!ticksPerBeat) {
    throw reject(' counts time in SMPTE frames; export it with ticks per quarter note.')
  }
  if (midi.tracks.filter((track) => track.some((event) => event.type === 'noteOn')).length > 1) {
    throw reject(' has notes in more than one track; one voice takes one track of notes.')
  }

  const events = eventsByTick(midi.tracks)
  const secondsAt = tempoMap(events, ticksPerBeat)

  // Note-ons and note-offs are paired in file order: a note-off ends the earliest sounding note of
  // its pitch, and a note-off with nothing of its pitch sounding is ignored.
  const paired: { startTick: number; endTick: number; pitch: number; velocity: number }[] = []
  const sounding = new Map<number, { startTick: number; velocity: number }[]>()
  for (const { tick, event } of events) {
    if (event.type === 'noteOn') {
      const started = sounding.get(event.noteNumber) ?? []
      started.push({ startTick: tick, velocity: event.velocity })
      sounding.set(event.noteNumber, started)
    } else if (event.type === 'noteOff') {
      const started = sounding.get(event.noteNumber)?.shift()
      if (started) {
        paired.push({ ...started, endTick: tick, pitch: event.noteNumber })
      }
    }
  }
  const neverEnds = [...sounding.values()].flat().sort((a, b) => a.startTick - b.startTick)[0]
  if (neverEnds) {
    throw reject(`: the note at ${secondsAt(neverEnds.startTick).toFixed(3)} s never ends.`)
  }

  // A note that starts and ends at one tick has no length and makes no sound: skip it.
  const lasting = paired.filter((note) => note.endTick > note.startTick).sort((a, b) => a.startTick - b.startTick)
  lasting.forEach((note, i) => {
    // A note may start at the tick the previous one ends.
    if (i > 0 && note.startTick < lasting[i - 1].endTick) {
      throw reject(`: notes overlap at ${secondsAt(note.startTick).toFixed(3)} s.`)
    }
  })
  const notes = lasting.map(({ startTick, endTick, pitch, velocity }) => ({
    start: secondsAt(startTick),
    end: secondsAt(endTick),
    pitch,
    velocity
  }))
  if (!notes.length) {
    throw reject(' has no notes.')
  }
  return notes
}

const eventsByTick = (tracks: MidiEvent[][]) =>
  tracks
    .flatMap((track) => {
      let tick = 0
      return track.map((event) => {
        tick += event.deltaTime
        return { tick, event }
      })
    })
    .sort((a, b) => a.tick - b.tick)

/** Seconds from the start of the file at a tick, through every tempo change before it. */
const tempoMap = (events: { tick: number; event: MidiEvent }[], ticksPerBeat: number) => {
  const changes = [{ tick: 0, seconds: 0, microsecondsPerBeat: DEFAULT_MICROSECONDS_PER_BEAT }]
  for (const { tick, event } of events) {
    if (event.type !== 'setTempo') {
      continue
    }
    const last = changes[changes.length - 1]
    changes.push({
      tick,
      seconds: last.seconds + ((tick - last.tick) * last.microsecondsPerBeat) / ticksPerBeat / 1e6,
      microsecondsPerBeat: event.microsecondsPerBeat
    })
  }
  return (tick: number) => {
    const change = [...changes].reverse().find((candidate) => candidate.tick <= tick) ?? changes[0]
    return change.seconds + ((tick - change.tick) * change.microsecondsPerBeat) / ticksPerBeat / 1e6
  }
}

/**
 * One partial through all of a voice's notes: each note at its pitch with the fixed fade, squeezed to
 * fit a note shorter than the fade. Between two notes the amplitude stays silent while the frequency
 * glides to the next pitch, as Spear interpolates it.
 */
const breakpointsOf = (notes: Note[]): Breakpoint[] => notes.flatMap(breakpointsOfNote)

const breakpointsOfNote = (note: Note): Breakpoint[] => {
  const fit = Math.min(1, (note.end - note.start) / ENVELOPE_SECONDS)
  const freq = 440 * 2 ** ((note.pitch - 69) / 12)
  const point = (time: number, level: number) => ({
    time,
    freq,
    amp: amplitude(note.velocity * level)
  })
  const attackEnd = note.start + ATTACK_SECONDS * fit
  const decayEnd = attackEnd + DECAY_SECONDS * fit
  const releaseStart = Math.max(decayEnd, note.end - RELEASE_SECONDS * fit)
  return [
    point(note.start, SILENT),
    point(attackEnd, 1),
    point(decayEnd, SUSTAIN_LEVEL),
    point(releaseStart, SUSTAIN_LEVEL),
    point(note.end, SILENT)
  ]
}

/** The Max patch's level to amplitude: 0.6 dB per velocity step below 128, silent below 0.5. */
const amplitude = (gain: number) => (gain < 0.5 ? SILENT : 10 ** (((gain - 128) * 0.6) / 20))

/**
 * Walks one partial forward in time. `at` gives its frequency and amplitude at a time not earlier than
 * the previous call's; at a time two points share, the later one.
 */
const partialCursor = (partial: Breakpoint[]) => {
  let nextIndex = 0
  return (time: number) => {
    while (nextIndex < partial.length && partial[nextIndex].time <= time) {
      nextIndex++
    }
    if (nextIndex === 0 || nextIndex === partial.length) {
      return partial[nextIndex === 0 ? 0 : partial.length - 1]
    }
    const before = partial[nextIndex - 1]
    const after = partial[nextIndex]
    const share = (time - before.time) / (after.time - before.time)
    return {
      freq: before.freq + share * (after.freq - before.freq),
      amp: before.amp + share * (after.amp - before.amp)
    }
  }
}

/** Frame number of a time; the tolerance keeps a time on a frame, such as 7.00, on that frame. */
const firstFrameAtOrAfter = (time: number) => Math.ceil(time * FRAMES_PER_SECOND - 1e-6)
const lastFrameAtOrBefore = (time: number) => Math.floor(time * FRAMES_PER_SECOND + 1e-6)

const formatFrames = (partials: Breakpoint[][]) => {
  const spans = partials.map((partial) => ({
    first: firstFrameAtOrAfter(partial[0].time),
    last: lastFrameAtOrBefore(partial[partial.length - 1].time)
  }))
  const valueAt = partials.map(partialCursor)
  const frameCount = Math.max(...spans.map((span) => span.last)) + 1

  const lines = [
    'par-text-frame-format',
    'point-type index frequency amplitude',
    `partials-count ${partials.length}`,
    `frame-count ${frameCount}`,
    'frame-data'
  ]
  for (let frame = 0; frame < frameCount; frame++) {
    // Each frame's time is computed from its number, so rounding errors do not add up over a track.
    const time = frame / FRAMES_PER_SECOND
    const values = partials.flatMap((_, index) => {
      if (frame < spans[index].first || frame > spans[index].last) {
        return []
      }
      const { freq, amp } = valueAt[index](time)
      return [`${index} ${freq.toFixed(6)} ${amp.toFixed(6)}`]
    })
    lines.push([time.toFixed(6), values.length, ...values].join(' '))
  }
  return lines.join('\n') + '\n'
}
