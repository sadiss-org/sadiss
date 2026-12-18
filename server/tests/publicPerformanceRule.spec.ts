import mongoose from 'mongoose'
import { describe, it, expect } from 'vitest'
import { SadissPerformance, Track, TrackPerformance, User } from '../models'
import { mockUser } from './setupTests'
import { refusesValue, validationMessage } from '../errors/validationMessage'

// The rule is enforced by the models, so these tests write through the models
// directly, the way any caller other than the admin routes would.

const createUser = (username: string) => User.create({ username, email: `${username}@example.com`, password: 'not used' })

const createTrack = (name: string, isPublic: boolean) =>
  Track.create({ name, isPublic, mode: 'choir', waveform: 'sine', creator: mockUser.id })

const createPerformance = (name: string, isPublic: boolean, creator: unknown = mockUser.id) =>
  SadissPerformance.create({ name, isPublic, creator })

const link = (track: unknown, performance: unknown) => TrackPerformance.create({ track, performance, sortOrder: 1, startTime: 0 })

/** Saves the document, expecting validation to refuse it, and returns the refusal. */
const refusal = async (save: Promise<unknown>) => {
  const error = await save.then(
    () => undefined,
    (err: unknown) => err
  )
  if (!(error instanceof mongoose.Error.ValidationError)) {
    throw new Error(`Expected a validation error, got ${String(error)}`)
  }
  return error
}

describe('a public performance holds only public tracks', () => {
  describe('making a track private', () => {
    it('is refused while a public performance holds it, naming the performances and their owners', async () => {
      const bea = await createUser('Bea')
      const track = await createTrack('Choir A', true)
      await link(track._id, (await createPerformance('Open Air', true, bea._id))._id)
      await link(track._id, (await createPerformance('Night Walk', true))._id)
      await link(track._id, (await createPerformance('Rehearsal', false))._id)

      track.isPublic = false
      const error = await refusal(track.save())

      expect(error.errors.isPublic.message).toContain('Open Air (owner Bea)')
      expect(error.errors.isPublic.message).toContain(`Night Walk (owner ${mockUser.username})`)
      expect(error.errors.isPublic.message).not.toContain('Rehearsal')
      expect((await Track.findById(track._id).lean())!.isPublic).toBe(true)
    })

    it('is allowed when the only public performance holding it is deleted, or its link is', async () => {
      const track = await createTrack('Choir A', true)
      const deletedPerformance = await createPerformance('Gone', true)
      await link(track._id, deletedPerformance._id)
      await SadissPerformance.findByIdAndUpdate(deletedPerformance._id, { deleted: true })
      const removedLink = await link(track._id, (await createPerformance('Open Air', true))._id)
      await TrackPerformance.findByIdAndUpdate(removedLink._id, { deleted: true })

      track.isPublic = false
      await track.save()
    })

    it('gets the field its own answer, not the rule, when isPublic is not a boolean', async () => {
      const track = await createTrack('Choir A', true)
      await link(track._id, (await createPerformance('Open Air', true))._id)

      track.set({ isPublic: null })
      const error = await refusal(track.save())

      expect(error.errors.isPublic.kind).toBe('required')
      expect(error.errors.isPublic.message).not.toContain('public performance')
    })
  })

  describe('making a performance public', () => {
    it('is refused while it holds private tracks, without naming the tracks or their owners', async () => {
      const performance = await createPerformance('Open Air', false)
      await link((await createTrack('Choir A', false))._id, performance._id)
      await link((await createTrack('Drone B', true))._id, performance._id)

      performance.isPublic = true
      const error = await refusal(performance.save())

      expect(error.errors.isPublic.message).toContain('this performance holds private tracks')
      expect(error.errors.isPublic.message).toContain('remove them from it or make them public')
      expect(error.errors.isPublic.message).not.toContain('Choir A')
      expect(error.errors.isPublic.message).not.toContain('Drone B')
      expect(error.errors.isPublic.message).not.toContain(mockUser.username)
      expect((await SadissPerformance.findById(performance._id).lean())!.isPublic).toBe(false)
    })

    it('gets the field its own answer, not the rule, when isPublic is not a boolean', async () => {
      const performance = await createPerformance('Open Air', false)
      await link((await createTrack('Choir A', false))._id, performance._id)

      performance.set({ isPublic: null })
      const error = await refusal(performance.save())

      expect(error.errors.isPublic.kind).toBe('required')
    })
  })

  describe('edits that leave isPublic as stored', () => {
    it('are saved even where stored data already breaks the rule', async () => {
      const track = await createTrack('Choir A', true)
      const performance = await createPerformance('Open Air', true)
      const existingLink = await link(track._id, performance._id)
      await Track.findByIdAndUpdate(track._id, { isPublic: false })

      const storedTrack = await Track.findById(track._id)
      storedTrack!.set({ name: 'renamed', isPublic: false })
      await storedTrack!.save()

      performance.set({ name: 'renamed', isPublic: true })
      await performance.save()

      existingLink.startTime = 1000
      await existingLink.save()
    })
  })

  describe('linking a track to a performance', () => {
    it('refuses a private track in a public performance, naming the track, through create', async () => {
      const track = await createTrack('Choir A', false)
      const performance = await createPerformance('Open Air', true)

      const error = await refusal(link(track._id, performance._id))

      expect(error.errors.track.message).toContain('Choir A')
      expect(await TrackPerformance.countDocuments({ performance: performance._id })).toBe(0)
    })

    it('refuses private tracks in a public performance through insertMany, naming every one, and inserts none of the batch', async () => {
      const performance = await createPerformance('Open Air', true)
      const publicTrack = await createTrack('Drone B', true)
      const privateTracks = [await createTrack('Choir A', false), await createTrack('Speech C', false)]

      const error = await TrackPerformance.insertMany([
        { track: publicTrack._id, performance: performance._id, sortOrder: 1, startTime: 0 },
        ...privateTracks.map((track, index) => ({
          track: track._id,
          performance: performance._id,
          sortOrder: index + 2,
          startTime: 0
        }))
      ]).then(
        () => undefined,
        (err: unknown) => err
      )

      expect(error).toBeInstanceOf(Error)
      const message = error instanceof Error ? error.message : ''
      expect(message).toContain('Choir A')
      expect(message).toContain('Speech C')
      expect(message).not.toContain('Drone B')
      expect(await TrackPerformance.countDocuments({ performance: performance._id })).toBe(0)
    })

    it('says "it" for one private track and "them" for several', async () => {
      const performance = await createPerformance('Open Air', true)
      const [choir, speech] = [await createTrack('Choir A', false), await createTrack('Speech C', false)]

      const one = await refusal(link(choir._id, performance._id))
      const several = await TrackPerformance.insertMany([
        { track: choir._id, performance: performance._id, sortOrder: 1, startTime: 0 },
        { track: speech._id, performance: performance._id, sortOrder: 2, startTime: 0 }
      ]).then(
        () => '',
        (err: unknown) => (err instanceof Error ? err.message : '')
      )

      expect(one.errors.track.message).toContain('this track is private: Choir A. Make it public first, or add it to a private')
      expect(several).toContain('these tracks are private: Choir A, Speech C. Make them public first, or add them to a private')
    })

    it('takes a single link given to insertMany without an array', async () => {
      const performance = await createPerformance('Open Air', true)

      await TrackPerformance.insertMany({
        track: (await createTrack('Drone B', true))._id,
        performance: performance._id,
        sortOrder: 1,
        startTime: 0
      })
      const error = await refusal(
        TrackPerformance.insertMany({
          track: (await createTrack('Choir A', false))._id,
          performance: performance._id,
          sortOrder: 2,
          startTime: 0
        })
      )

      expect(validationMessage(error)).toContain('Choir A')
      expect(await TrackPerformance.countDocuments({ performance: performance._id })).toBe(1)
    })

    it('answers a malformed id in insertMany as a value of the wrong type', async () => {
      const performance = await createPerformance('Open Air', true)

      const error = await refusal(
        TrackPerformance.insertMany([{ track: 'not-an-id', performance: performance._id, sortOrder: 1, startTime: 0 }])
      )

      expect(error.errors.track).toBeInstanceOf(mongoose.Error.CastError)
      expect(refusesValue(error)).toBe(true)
    })

    it('reports a missing field together with the rule when one insertMany breaks both', async () => {
      const performance = await createPerformance('Open Air', true)

      const error = await refusal(
        TrackPerformance.insertMany([
          { track: (await createTrack('Choir A', false))._id, performance: performance._id, sortOrder: 1, startTime: 0 },
          { track: (await createTrack('Drone B', true))._id, performance: performance._id, startTime: 0 }
        ])
      )

      expect(refusesValue(error)).toBe(true)
      expect(validationMessage(error)).toContain('A place in the running order is required.')
      expect(validationMessage(error)).toContain('Choir A')
      expect(await TrackPerformance.countDocuments({ performance: performance._id })).toBe(0)
    })

    it('allows a private track in a public performance that is deleted', async () => {
      const performance = await createPerformance('Gone', true)
      await SadissPerformance.findByIdAndUpdate(performance._id, { deleted: true })

      await link((await createTrack('Choir A', false))._id, performance._id)
    })

    it('allows a private track in a private performance and a public track in a public one', async () => {
      await link((await createTrack('Choir A', false))._id, (await createPerformance('Rehearsal', false))._id)
      await link((await createTrack('Drone B', true))._id, (await createPerformance('Open Air', true))._id)
    })
  })
})
