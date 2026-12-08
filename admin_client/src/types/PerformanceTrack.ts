import { Track } from "."

/**
 * A track as a performance's page loads it: in the performance's order, with
 * its creator as a bare id rather than an id and a name.
 */
type PerformanceTrack = Omit<Track, "creator"> & { creator: string }

export default PerformanceTrack
