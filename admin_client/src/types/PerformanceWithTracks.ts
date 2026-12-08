import { PerformanceTrack, SadissPerformance } from "."

/** A performance as its own page loads it: with its tracks, without a count. */
type PerformanceWithTracks = Pick<
  SadissPerformance,
  "_id" | "name" | "creator"
> & {
  tracks: PerformanceTrack[]
}

export default PerformanceWithTracks
