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

export const roundTripRtt: (r: RoundTrip) => number
export const roundTripOffset: (r: RoundTrip) => number

export class ServerClock {
  constructor(windowSize?: number, keepFraction?: number, stepThresholdMs?: number)
  add(r: RoundTrip): void
  offsetMs(): number | null
  estimate(): { offsetMs: number; rttMs: number; roundTrips: number } | null
  posAt(perfNowMs: number): number
}
