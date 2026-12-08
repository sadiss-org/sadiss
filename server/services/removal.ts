import { FilterQuery, Types } from 'mongoose'
import { TrackPerformance } from '../models/trackPerformance'
import { notDeleted, softDelete } from '../models/softDelete'
import { ConflictError } from '../errors'
import { isPlaying } from './playbackService'
import { TrackPerformanceDocument } from '../types'

type SoftDeletable = Parameters<typeof softDelete>[0]

/**
 * Removes the track performances `links` matches, and then `record` if one is
 * given: a track or a performance whose links go with it. Every removal of a
 * track performance goes through here.
 *
 * Links already removed are left as they are, so they keep when and by whom
 * they were removed. Nothing is removed while a performance plays the track of
 * one of the links: playback would go on with no track left in the admin to
 * stop it from, and a deleted performance cannot be stopped at all. `refusal`
 * is the message the refusal answers with. It may reach someone who cannot see
 * the performance that plays, so it does not name it.
 */
/** The refusal for removing a track, or its place in a performance, while a performance plays it. */
export const TRACK_PLAYING = 'A performance is playing this track. Try again once it has stopped.'

/** The refusal for deleting a performance while it plays. Only its creator can delete it, and can stop it. */
export const PERFORMANCE_PLAYING = 'This performance is playing. Stop playback before deleting it.'

export const removeWithLinks = async ({
  links,
  record,
  userId,
  refusal
}: {
  links: FilterQuery<TrackPerformanceDocument>
  record?: SoftDeletable
  userId: Types.ObjectId
  refusal: string
}) => {
  const linksToRemove = await TrackPerformance.find({ ...links, ...notDeleted })

  if (linksToRemove.some((link) => isPlaying(String(link.performance), String(link.track)))) {
    throw new ConflictError(refusal)
  }

  for (const link of linksToRemove) {
    await softDelete(link, userId)
  }
  if (record) {
    await softDelete(record, userId)
  }
}
