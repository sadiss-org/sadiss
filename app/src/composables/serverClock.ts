/**
 * The self-hosted shared clock that keeps all devices in sync. Its rule lives
 * in the shared module so the Max controller applies the same one.
 */
export interface RoundTrip {
  /** Client performance.now (ms) when the ping was sent. */
  t0: number
  /** Server Date.now (ms) when it received the ping. */
  serverRecv: number
  /** Server Date.now (ms) when it sent the response. */
  serverSend: number
  /** Client performance.now (ms) when the response arrived. */
  t3: number
}

export { roundTripOffset, roundTripRtt, ServerClock } from '@shared/serverClock.js'
