import { Document, Model } from 'mongoose'
import { SadissPerformanceDocument, TrackDocument, TrackPerformanceDocument, UserDocument } from '../types'

/*
 * A public performance may hold only public tracks.
 *
 * The track, performance and track-performance schemas use the validators
 * below, so every save, create and insertMany that would break the rule fails
 * validation with one of the messages below, whoever writes. Update queries
 * such as findByIdAndUpdate skip validation and so skip the rule too.
 *
 * Only a change of isPublic, or a new link, is checked. An edit that leaves
 * isPublic as stored passes even where stored data already breaks the rule,
 * so such data does not block edits of other fields.
 */

const rule = 'A public performance can hold only public tracks'

const notDeleted = { deleted: { $ne: true } }

type Owner = Pick<UserDocument, 'username'> | null

/** "Name (owner username)" for each, joined for a message. */
const namesWithOwners = (documents: { name: string; creator: Owner }[]) =>
  documents.map(({ name, creator }) => `${name} (owner ${creator?.username ?? 'unknown'})`).join(', ')

/**
 * The models the rule reads, looked up by name on the validated document's
 * connection. The model modules import this one, so it cannot import them.
 */
const modelsFor = (document: Document) => ({
  Track: document.$model<Model<TrackDocument>>('Track'),
  SadissPerformance: document.$model<Model<SadissPerformanceDocument>>('SadissPerformance'),
  TrackPerformance: document.$model<Model<TrackPerformanceDocument>>('TrackPerformance')
})

const publicPerformancesHolding = async (track: TrackDocument) => {
  const { SadissPerformance, TrackPerformance } = modelsFor(track)
  return SadissPerformance.find(
    {
      _id: { $in: await TrackPerformance.distinct('performance', { track: track._id, ...notDeleted }) },
      isPublic: true,
      ...notDeleted
    },
    'name creator'
  ).populate<{ creator: Owner }>('creator', 'username')
}

const privateTracksIn = async (performance: SadissPerformanceDocument) => {
  const { Track, TrackPerformance } = modelsFor(performance)
  return Track.find(
    {
      _id: { $in: await TrackPerformance.distinct('track', { performance: performance._id, ...notDeleted }) },
      isPublic: { $ne: true },
      ...notDeleted
    },
    'name creator'
  ).populate<{ creator: Owner }>('creator', 'username')
}

/**
 * Validates a track's isPublic. A stored track may turn private only while no
 * public performance holds it. The message names those performances and their
 * owners, who are the ones able to remove the track or make the performance
 * private. A value other than false is left to the field's own validation.
 */
export async function trackMayTurnPrivate(this: TrackDocument, isPublic: unknown) {
  if (isPublic !== false || this.isNew || !this.isModified('isPublic')) {
    return true
  }
  const performances = await publicPerformancesHolding(this)
  if (performances.length) {
    throw new Error(
      `${rule}, and this track is in these public performances: ${namesWithOwners(performances)}. ` +
        'To make the track private, the owner of each performance must first make it private or remove the track from it.'
    )
  }
  return true
}

/**
 * Validates a performance's isPublic. A stored performance may turn public
 * only while it holds no private track. A value other than true is left to the
 * field's own validation.
 */
export async function performanceMayTurnPublic(this: SadissPerformanceDocument, isPublic: unknown) {
  if (isPublic !== true || this.isNew || !this.isModified('isPublic')) {
    return true
  }
  const tracks = await privateTracksIn(this)
  if (tracks.length) {
    throw new Error(
      `${rule}, and this performance holds these private tracks: ${namesWithOwners(tracks)}. ` +
        'To make the performance public, first remove those tracks from it, or have their owners make them public.'
    )
  }
  return true
}

/**
 * Validates a new link's track: a public performance may not take a private
 * track. A deleted track or performance is left alone, as in the checks above.
 */
export async function linkKeepsRule(this: TrackPerformanceDocument) {
  if (!this.isNew) {
    return true
  }
  const { Track, SadissPerformance } = modelsFor(this)
  const [track, performance] = await Promise.all([
    Track.findOne({ _id: this.track, ...notDeleted }, 'name isPublic'),
    SadissPerformance.findOne({ _id: this.performance, ...notDeleted }, 'isPublic')
  ])
  if (track && performance?.isPublic && !track.isPublic) {
    throw new Error(
      `${rule}, and the track ${track.name} is private. Make the track public first, or add it to a private performance.`
    )
  }
  return true
}
