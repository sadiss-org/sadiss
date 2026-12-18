import { Track } from "."

/**
 * A track as a performance's page loads it: in the performance's order, with
 * its creator as a bare id rather than an id and a name. A link whose track the
 * account cannot see is a placeholder with only its place in the performance.
 */
type PerformanceTrack =
  | (Omit<Track, "creator"> & { creator: string })
  | { hidden: true; trackPerformanceId: string; sortOrder: number; startTime: number }

export default PerformanceTrack
