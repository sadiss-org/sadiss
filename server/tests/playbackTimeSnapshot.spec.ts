import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PlaybackSession } from '../playbackSession'
import { PerformanceLog } from '../lib/logRecords'
import { Recipient } from '../lib/audience'
import { Frame, PartialChunk, TrackSettings } from '../types'

const noLog: PerformanceLog = { write: () => undefined }

const partial = (index: number): PartialChunk => ({
  index,
  startTime: 0,
  endTime: 1,
  breakpoints: [{ time: 0, freq: 100, amp: 0.5 }]
})

const frame = (): Frame => ({ partials: [partial(0)], ttsInstructions: {} })

const settings: TrackSettings = { mode: 'choir', waveform: 'sine', ttsRate: 1 }

const listener = (): Recipient & { received: string[] } => {
  const received: string[] = []
  return {
    id: 'device',
    choirId: 0,
    ttsLang: { iso: 'en-US', lang: 'English' },
    received,
    send: (data: string) => received.push(data)
  }
}

const audience = () => [listener()]

describe('a playback session snapshot for a controller', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(100 * 1000)
  })

  it('says nothing is playing before the session starts', () => {
    const session = new PlaybackSession('perf', 'track', [frame(), frame()], 0, false, settings)

    expect(session.controllerProgress(100)).toEqual({ playing: false })
  })

  it('reports track time from the server clock, negative during the chunk lead', () => {
    const session = new PlaybackSession('perf', 'track', [frame(), frame()], 0, false, settings)
    session.start(100, audience, noLog)

    expect(session.controllerProgress(100)).toEqual({
      playing: true,
      trackId: 'track',
      loop: false,
      serverTime: 100,
      trackTimeS: -2,
      trackLengthS: 2
    })
    expect(session.controllerProgress(102)).toMatchObject({ serverTime: 102, trackTimeS: 0 })
    expect(session.controllerProgress(103.5)).toMatchObject({ serverTime: 103.5, trackTimeS: 1.5 })
  })

  it('accounts for a stored start position', () => {
    const session = new PlaybackSession('perf', 'track', [frame(), frame(), frame()], 2, false, settings)
    session.start(100, audience, noLog)

    // With startAtChunk 2 and the 2 s lead, track time 0 is at the start command.
    expect(session.controllerProgress(100)).toMatchObject({ trackTimeS: 0, trackLengthS: 3 })
    expect(session.controllerProgress(102)).toMatchObject({ trackTimeS: 2 })
  })

  it('reports a looping track within its round, and negative only during the first lead', () => {
    const session = new PlaybackSession('perf', 'track', [frame(), frame()], 0, true, settings)
    session.start(100, audience, noLog)

    expect(session.controllerProgress(100)).toMatchObject({ trackTimeS: -2 })

    // By now the last chunk of the first round has been sent, while it is still sounding.
    vi.advanceTimersByTime(3000)

    expect(session.controllerProgress(103)).toMatchObject({ trackTimeS: 1 })
    expect(session.controllerProgress(104)).toMatchObject({ playing: true, trackTimeS: 0, trackLengthS: 2 })
    expect(session.controllerProgress(105.5)).toMatchObject({ trackTimeS: 1.5 })
  })

  it('says nothing is playing after the session stops', () => {
    const session = new PlaybackSession('perf', 'track', [frame()], 0, false, settings)
    session.start(100, audience, noLog)
    session.stop()

    expect(session.controllerProgress(101)).toEqual({ playing: false })
  })
})
