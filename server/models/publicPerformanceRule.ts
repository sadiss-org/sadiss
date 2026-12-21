import mongoose, { Model, Types } from 'mongoose'
import { InvalidInputError } from '../errors'
import { SadissPerformanceDocument, TrackDocument, TrackPerformanceDocument, UserDocument } from '../types'
import { notDeleted } from './softDelete'

/*
 * A public performance may hold only public tracks.
 *
 * The track, performance and track-performance schemas use the validators
 * and the insertMany hook below, so every save, create and insertMany that
 * would break the rule fails validation with one of the messages below,
 * whoever writes. Update queries
 * such as findByIdAndUpdate skip validation and so skip the rule too.
 *
 * Only a change of isPublic, or a new link, is checked. An edit that leaves
 * isPublic as stored passes even where stored data already breaks the rule,
 * so such data does not block edits of other fields.
 *
 * A refusal is an InvalidInputError carrying the message for the user, which
 * mongoose keeps as the reason of the field's validation error. Any other
 * error, such as a failed query, is not a refusal and must not be answered as
 * one.
 */

const rule = 'A public performance can hold only public tracks'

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

const publicPerformancesHolding = async (trackId: Types.ObjectId) => {
  const { SadissPerformance, TrackPerformance } = await models()
  const performanceIds = await TrackPerformance.distinct('performance', { track: trackId, ...notDeleted })
  return SadissPerformance.find(
    { _id: { $in: performanceIds }, isPublic: true, ...notDeleted },
    'name creator'
  ).populate<{ creator: Owner }>('creator', 'username')
}

const privateTracksIn = async (performanceId: Types.ObjectId) => {
  const { Track, TrackPerformance } = await models()
  const trackIds = await TrackPerformance.distinct('track', { performance: performanceId, ...notDeleted })
  return Track.find({ _id: { $in: trackIds }, isPublic: { $ne: true }, ...notDeleted }, 'name creator').populate<{
    creator: Owner
  }>('creator', 'username')
}

/** What the isPublic validators read from the document they run on. */
interface IsPublicValidatorContext {
  isNew: boolean
  isModified(path: string): boolean
  _id: Types.ObjectId
}

/**
 * Validates a track's isPublic. A stored track may turn private only while no
 * public performance holds it. The message names those performances and their
 * owners, who are the ones able to remove the track or make the performance
 * private. A value other than false is left to the field's own validation.
 */
export async function trackMayTurnPrivate(this: IsPublicValidatorContext, isPublic: unknown) {
  if (isPublic !== false || this.isNew || !this.isModified('isPublic')) {
    return true
  }
  const performances = await publicPerformancesHolding(this._id)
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
export async function performanceMayTurnPublic(this: IsPublicValidatorContext, isPublic: unknown) {
  if (isPublic !== true || this.isNew || !this.isModified('isPublic')) {
    return true
  }
  const tracks = await privateTracksIn(this._id)
  if (tracks.length) {
    throw new InvalidInputError(
      `${rule}, and this performance holds these private tracks: ${namesWithOwners(tracks)}. ` +
        'To make the performance public, first remove those tracks from it, or have their owners make them public.'
    )
  }
  return true
}

/** The fields of a new link the rule reads. */
interface NewLink {
  track: Types.ObjectId
  performance: Types.ObjectId
}

/**
 * The refusal for new links that would put a private track in a public
 * performance, naming every such track, or undefined when there are none. A
 * deleted track or performance is left alone, as in the checks above.
 */
const linkRefusal = async (links: NewLink[]) => {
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
    return undefined
  }
  const privateTracks = await Track.find(
    { _id: { $in: tracksInPublicPerformances }, isPublic: { $ne: true }, ...notDeleted },
    'name'
  )
  if (!privateTracks.length) {
    return undefined
  }
  const names = privateTracks.map((track) => track.name).join(', ')
  return privateTracks.length === 1
    ? `${rule}, and this track is private: ${names}. Make it public first, or add it to a private performance.`
    : `${rule}, and these tracks are private: ${names}. Make them public first, or add them to a private performance.`
}

/** What the link validator reads from the document it runs on. */
interface LinkValidatorContext {
  isNew: boolean
  track: Types.ObjectId
  performance: Types.ObjectId
}

/** Validates a new link's track. */
export async function linkKeepsRule(this: LinkValidatorContext) {
  const refusal = this.isNew ? await linkRefusal([{ track: this.track, performance: this.performance }]) : undefined
  if (refusal) {
    throw new InvalidInputError(refusal)
  }
  return true
}

/**
 * Checks every link of an insertMany before any is inserted, so one error
 * names every private track, together with whatever else is wrong with the
 * links, such as a missing field or an id that is no id. The batch is refused
 * whole even with ordered: false, where mongoose would insert the valid links.
 *
 * The hook runs before mongoose turns the given objects, or the one object,
 * into documents, so it makes them itself. Each link is validated with
 * validate(), which runs both the synchronous and the asynchronous validators;
 * the rule validator is then checked here for all links at once so one error
 * names every private track.
 */
export async function linksKeepRule(this: Model<TrackPerformanceDocument>, given: unknown) {
  const links = (Array.isArray(given) ? given : [given]).map((link) => new this(link))
  const error = new mongoose.Error.ValidationError()
  const addError = (path: string, fieldError: mongoose.Error.ValidatorError | mongoose.Error.CastError) =>
    error.addError(path in error.errors ? `${path}.${Object.keys(error.errors).length}` : path, fieldError)

  for (const link of links) {
    try {
      await link.validate()
    } catch (validationError) {
      if (validationError instanceof mongoose.Error.ValidationError) {
        for (const [path, fieldError] of Object.entries(validationError.errors)) {
          addError(path, fieldError)
        }
      } else {
        throw validationError
      }
    }
  }
  const refusal = await linkRefusal(links.filter((link) => link.track && link.performance))
  if (refusal) {
    addError(
      'track',
      new mongoose.Error.ValidatorError({ message: refusal, path: 'track', reason: new InvalidInputError(refusal) })
    )
  }
  if (Object.keys(error.errors).length) {
    throw error
  }
}
