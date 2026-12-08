import type { RouteLocationRaw } from "vue-router"
import { Track } from "../types"

/**
 * Only a track's creator may change or delete it. The server refuses anyone
 * else, so the admin offers those actions to the creator alone.
 */
export const isTrackOwner = (track: Track, userId: string | null) =>
  track.creator._id === userId

/**
 * Where a request to open a track's edit form goes instead, or undefined when
 * the form may open. A track missing from the loaded tracks (unknown, or not
 * visible to this user) sends the user to the track list; a track someone else
 * created opens read-only.
 */
export const editTrackRedirect = (
  track: Track | undefined,
  userId: string | null
): RouteLocationRaw | undefined => {
  if (!track) {
    return { name: "Tracks" }
  }
  if (!isTrackOwner(track, userId)) {
    return { name: "ViewTrack", params: { trackId: track._id } }
  }
  return undefined
}
