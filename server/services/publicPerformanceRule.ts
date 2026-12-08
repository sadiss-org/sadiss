import { TrackPerformance } from '../models'
import { SadissPerformanceDocument, TrackDocument } from '../types'

/** A public performance may hold only public tracks. */
export const breaksPublicPerformanceRule = (
  track: Pick<TrackDocument, 'isPublic'>,
  performance: Pick<SadissPerformanceDocument, 'isPublic'>
) => performance.isPublic && !track.isPublic

export interface PublicPerformanceRuleBreach {
  trackName: string
  performanceName: string
}

/**
 * The track and performance pairs that would break the rule once this edited,
 * still unsaved track or performance is saved. Every live link of the edited
 * side is read against its new isPublic value. An edit that leaves isPublic as
 * stored breaks nothing new, so it returns no pairs even where stored data
 * already breaks the rule.
 */
export async function publicPerformanceRuleBreaches(
  edited: { track: TrackDocument } | { performance: SadissPerformanceDocument }
): Promise<PublicPerformanceRuleBreach[]> {
  const editedDocument = 'track' in edited ? edited.track : edited.performance
  if (!editedDocument.isModified('isPublic')) {
    return []
  }

  const links = await TrackPerformance.find({
    ...('track' in edited ? { track: edited.track._id } : { performance: edited.performance._id }),
    deleted: { $ne: true }
  })
    .populate('track', 'name isPublic deleted')
    .populate('performance', 'name isPublic deleted')

  return links
    .map((link) => ({
      track: 'track' in edited ? edited.track : link.track,
      performance: 'performance' in edited ? edited.performance : link.performance
    }))
    .filter(
      ({ track, performance }) =>
        track && performance && !track.deleted && !performance.deleted && breaksPublicPerformanceRule(track, performance)
    )
    .map(({ track, performance }) => ({ trackName: track.name, performanceName: performance.name }))
}

/** Each name once, in the order first seen, joined for a message. */
export const listNames = (names: string[]) => Array.from(new Set(names)).join(', ')
