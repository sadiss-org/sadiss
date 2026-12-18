import { Track } from "."

/**
 * A track as a performance's page loads it: in the performance's order, with
 * its creator as a bare id rather than an id and a name.
 */
export type VisibleTrack = Omit<Track, "creator"> & { creator: string }

/**
 * A linked track the account cannot see, kept only for its place in the
 * performance.
 */
type HiddenTrack = {
  hidden: true
  _id: string
  trackPerformanceId: string
}

type PerformanceTrack = VisibleTrack | HiddenTrack

export const isVisibleTrack = (
  track: PerformanceTrack
): track is VisibleTrack => !("hidden" in track)

export default PerformanceTrack
