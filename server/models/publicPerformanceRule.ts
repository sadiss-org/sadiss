import { InvalidInputError } from '../errors'
import { SadissPerformanceDocument, TrackDocument, UserDocument } from '../types'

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
 *
 * A refusal is an InvalidInputError carrying the message for the user. Any
 * other error, such as a failed query, is not a refusal and must not be
 * answered as one.
 */

const rule = 'A public performance can hold only public tracks'

const notDeleted = { deleted: { $ne: true } }

type Owner = Pick<UserDocument, 'username'> | null

/** "Name (owner username)" for each, joined for a message. */
const namesWithOwners = (documents: { name: string; creator: Owner }[]) =>
  documents.map(({ name, creator }) => `${name} (owner ${creator?.username ?? 'unknown'})`).join(', ')

/**
 * The models the rule reads, User included for the owners' names. Loaded when
 * the rule runs rather than when this module loads: the model modules import
 * this one, and a program may load one model without the others.
 */
const models = () => import('./index')

const publicPerformancesHolding = async (track: TrackDocument) => {
  const { SadissPerformance, TrackPerformance } = await models()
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
  const { Track, TrackPerformance } = await models()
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
    throw new InvalidInputError(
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
    throw new InvalidInputError(
      `${rule}, and this performance holds these private tracks: ${namesWithOwners(tracks)}. ` +
        'To make the performance public, first remove those tracks from it, or have their owners make them public.'
    )
  }
  return true
}

/** The fields of a new link the rule reads, as a document or as the plain object given to insertMany. */
interface NewLink {
  track: unknown
  performance: unknown
}

/**
 * Refuses new links that would put a private track in a public performance,
 * naming every such track in one message. A deleted track or performance is
 * left alone, as in the checks above.
 */
const refuseLinksBreakingRule = async (links: NewLink[]) => {
  const { Track, SadissPerformance } = await models()
  const publicPerformances = await SadissPerformance.find(
    { _id: { $in: links.map((link) => link.performance) }, isPublic: true, ...notDeleted },
    '_id'
  )
  const publicPerformanceIds = new Set(publicPerformances.map((performance) => String(performance._id)))
  const tracksInPublicPerformances = links
    .filter((link) => publicPerformanceIds.has(String(link.performance)))
    .map((link) => link.track)
  if (!tracksInPublicPerformances.length) {
    return
  }
  const privateTracks = await Track.find(
    { _id: { $in: tracksInPublicPerformances }, isPublic: { $ne: true }, ...notDeleted },
    'name'
  )
  if (privateTracks.length) {
    const names = privateTracks.map((track) => track.name).join(', ')
    throw new InvalidInputError(
      `${rule}, and ${privateTracks.length === 1 ? 'this track is' : 'these tracks are'} private: ${names}. ` +
        'Make them public first, or add them to a private performance.'
    )
  }
}

/** Validates a new link's track. */
export async function linkKeepsRule(this: NewLink & { isNew: boolean }) {
  if (this.isNew) {
    await refuseLinksBreakingRule([this])
  }
  return true
}

/**
 * Checks every link of an insertMany before any is inserted, so one message
 * names every private track. Mongoose passes its next callback first; the
 * returned promise ends the hook instead.
 */
export async function linksKeepRule(_next: unknown, links: NewLink[]) {
  await refuseLinksBreakingRule(links)
}
