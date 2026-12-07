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
 * The fade every note gets, as the Max patch that used to do this conversion writes it: points at a
 * fraction of the note's length, with a level from 0 to 1. Fast rise, drop to half, hold, fade out.
 */
const ENVELOPE = [
  { at: 0, level: SILENT },
  { at: 0.1, level: 1 },
  { at: 0.2, level: 0.5 },
  { at: 0.7, level: 0.5 },
  { at: 1, level: SILENT }
]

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

  const ticksPerBeat = midi.header.ticksPerBeat
  if (!ticksPerBeat) {
    throw reject(' counts time in SMPTE frames; export it with ticks per quarter note.')
  }
  if (midi.tracks.filter((track) => track.some((event) => event.type === 'noteOn')).length > 1) {
    throw reject(' has notes in more than one track; one voice takes one track of notes.')
  }

  const events = eventsByTick(midi.tracks)
  const secondsAt = tempoMap(events, ticksPerBeat)

  const notes: Note[] = []
  const open: { sounding: { pitch: number; velocity: number; tick: number } | null } = { sounding: null }
  for (const atTick of groupedByTick(events)) {
    const unmatchedEnds: number[] = []
    // Ends come first in a group, so a note that begins where the previous one stops is not an overlap.
    for (const { tick, event } of atTick) {
      if (event.type !== 'noteOff') {
        continue
      }
      if (open.sounding?.pitch === event.noteNumber) {
        notes.push({
          start: secondsAt(open.sounding.tick),
          end: secondsAt(tick),
          pitch: open.sounding.pitch,
          velocity: open.sounding.velocity
        })
        open.sounding = null
      } else {
        unmatchedEnds.push(event.noteNumber)
      }
    }
    for (const { tick, event } of atTick) {
      if (event.type !== 'noteOn') {
        continue
      }
      if (open.sounding) {
        throw reject(`: notes overlap at ${secondsAt(tick).toFixed(3)} s.`)
      }
      open.sounding = { pitch: event.noteNumber, velocity: event.velocity, tick }
    }
    // A note that starts and ends at one tick has no length and makes no sound: skip it.
    if (open.sounding && unmatchedEnds.includes(open.sounding.pitch)) {
      open.sounding = null
    }
  }
  if (open.sounding) {
    throw reject(`: the note at ${secondsAt(open.sounding.tick).toFixed(3)} s never ends.`)
  }
  if (!notes.length) {
    throw reject(' has no notes.')
  }
  return notes
}

/** All tracks' events by absolute tick, the events of one tick together. */
const groupedByTick = (events: { tick: number; event: MidiEvent }[]) => {
  const groups: { tick: number; event: MidiEvent }[][] = []
  for (const entry of events) {
    const last = groups[groups.length - 1]
    if (last && last[0].tick === entry.tick) {
      last.push(entry)
    } else {
      groups.push([entry])
    }
  }
  return groups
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
 * One partial through all of a voice's notes: each note at its pitch with the envelope stretched over
 * its length. Between two notes the amplitude stays silent while the frequency glides to the next
 * pitch, as Spear interpolates it.
 */
const breakpointsOf = (notes: Note[]): Breakpoint[] =>
  notes.flatMap((note) =>
    ENVELOPE.map(({ at, level }) => ({
      time: note.start + at * (note.end - note.start),
      freq: 440 * 2 ** ((note.pitch - 69) / 12),
      amp: amplitude(note.velocity * level)
    }))
  )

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
