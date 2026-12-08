import type { RouteLocationRaw } from "vue-router"
import { SadissPerformance, Track } from "../types"
import { useUserStore } from "../stores/useUserStore"

/** A track or performance: anything the admin shows with its creator. */
interface Created {
  creator: { _id: string }
}

/**
 * Only a record's creator may change or delete it. The admin offers those
 * actions to the creator alone.
 */
export const isOwner = (record: Created, userId: string | null) =>
  record.creator._id === userId

/** Whether the logged-in user created the record. */
export const isOwnedByMe = (record: Created) =>
  isOwner(record, useUserStore().loggedInUserId)

/**
 * Where a request to open a track's read-only page goes instead, or undefined
 * when the page may open. A track missing from the loaded tracks (unknown, or
 * not visible to this user) sends the user to the track list.
 */
export const viewTrackRedirect = (
  track: Track | undefined
): RouteLocationRaw | undefined => {
  if (!track) {
    return { name: "Tracks" }
  }
  return undefined
}

/**
 * Where a request to open a track's edit form goes instead, or undefined when
 * the form may open. A track missing from the loaded tracks goes to the track
 * list; a track someone else created opens read-only.
 */
export const editTrackRedirect = (
  track: Track | undefined
): RouteLocationRaw | undefined => {
  if (!track) {
    return viewTrackRedirect(track)
  }
  if (!isOwnedByMe(track)) {
    return { name: "ViewTrack", params: { trackId: track._id } }
  }
  return undefined
}

/**
 * Where a request to open a form that changes a performance (its edit form, or
 * the form that adds tracks to it) goes instead, or undefined when the form
 * may open. A performance missing from the loaded performances goes to the
 * performance list; a performance someone else created opens on its page.
 */
export const editPerformanceRedirect = (
  performance: SadissPerformance | undefined
): RouteLocationRaw | undefined => {
  if (!performance) {
    return { name: "Performances" }
  }
  if (!isOwnedByMe(performance)) {
    return {
      name: "PerformanceDetail",
      params: { performanceId: performance._id },
    }
  }
  return undefined
}
