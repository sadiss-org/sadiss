/**
 * The self-hosted shared clock that keeps all devices in sync. Its rule lives
 * in the shared module so the Max controller applies the same one.
 */
export type { RoundTrip } from '@shared/serverClock.js'
export { roundTripOffset, roundTripRtt, ServerClock } from '@shared/serverClock.js'
