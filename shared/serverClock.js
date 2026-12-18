/**
 * The self-hosted shared clock that keeps all devices in sync.
 *
 * Given the four timestamps of each measurement round trip, it recovers the
 * server's clock via the NTP method and exposes it as a position in seconds.
 * Estimation is offset-only over a rolling, lowest-RTT-filtered window: the
 * lowest-RTT round trips are the least path-asymmetric (the main source of NTP
 * bias), and frequent re-estimation absorbs the slow drift measured on real
 * devices (~0.4 ms/min), so no skew term is needed.
 *
 * Pure and dependency-free, shared between the phone app and the Max controller
 * so both apply the same rule.
 *
 * Plain JavaScript so Max's Node can load it without a build step; the types
 * in the JSDoc are checked under the app's strict TypeScript settings.
 */
// @ts-check

/**
 * The four timestamps of one measurement round trip.
 * @typedef {object} RoundTrip
 * @property {number} t0 Client performance.now (ms) when the ping was sent.
 * @property {number} serverRecv Server Date.now (ms) when it received the ping.
 * @property {number} serverSend Server Date.now (ms) when it sent the response.
 * @property {number} t3 Client performance.now (ms) when the response arrived.
 */

/**
 * Round-trip time (ms), excluding time spent on the server.
 * @param {RoundTrip} r
 * @returns {number}
 */
export const roundTripRtt = (r) => r.t3 - r.t0 - (r.serverSend - r.serverRecv)

/**
 * NTP offset (ms): server clock minus client performance.now.
 * @param {RoundTrip} r
 * @returns {number}
 */
export const roundTripOffset = (r) => (r.serverRecv - r.t0 + (r.serverSend - r.t3)) / 2

/**
 * @param {number[]} xs
 * @returns {number}
 */
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  const upper = s[mid] ?? Number.NaN
  return s.length % 2 ? upper : ((s[mid - 1] ?? upper) + upper) / 2
}

export class ServerClock {
  /**
   * @param windowSize      number of recent round trips to keep
   * @param keepFraction    fraction of the window (lowest-RTT) used for the estimate
   * @param stepThresholdMs offset jump (ms) beyond what round-trip asymmetry alone can
   *                        explain before pre-step samples are discarded
   */
  constructor(windowSize = 20, keepFraction = 0.5, stepThresholdMs = 1000) {
    /** @readonly */
    this.windowSize = windowSize
    /** @readonly */
    this.keepFraction = keepFraction
    /** @readonly */
    this.stepThresholdMs = stepThresholdMs
    /** @private @type {{ rtt: number; offset: number }[]} */
    this.samples = []
  }

  /**
   * Feed one measurement round trip.
   *
   * When the OS pauses `performance.now()` during sleep (or the server clock steps),
   * the offset shifts by more than network asymmetry (at most half the round-trip time
   * of each estimate) can account for. Clearing pre-step samples lets the clock re-lock
   * on that round trip instead of waiting for the window to flush.
   * @param {RoundTrip} r
   * @returns {void}
   */
  add(r) {
    const sample = { rtt: roundTripRtt(r), offset: roundTripOffset(r) }
    const current = this.estimate()
    if (current !== null) {
      const maxNetworkShift = Math.max(0, sample.rtt) / 2 + Math.max(0, current.rttMs) / 2
      if (Math.abs(sample.offset - current.offsetMs) > this.stepThresholdMs + maxNetworkShift) {
        this.samples = []
      }
    }
    this.samples.push(sample)
    if (this.samples.length > this.windowSize) this.samples.shift()
  }

  /**
   * Current offset estimate (ms), or null before any round trip.
   * @returns {number | null}
   */
  offsetMs() {
    return this.estimate()?.offsetMs ?? null
  }

  /**
   * The offset estimate with what it rests on: the median round trip of the
   * round trips it is made from, and how many the window holds. Null before any
   * round trip.
   * @returns {{ offsetMs: number; rttMs: number; roundTrips: number } | null}
   */
  estimate() {
    if (!this.samples.length) return null
    const byRtt = [...this.samples].sort((a, b) => a.rtt - b.rtt)
    const keep = byRtt.slice(0, Math.max(1, Math.floor(byRtt.length * this.keepFraction)))
    return { offsetMs: median(keep.map((k) => k.offset)), rttMs: median(keep.map((k) => k.rtt)), roundTrips: this.samples.length }
  }

  /**
   * Estimated shared time in seconds for a given local clock reading (ms).
   * Returns -1 (the player's "no value" sentinel) until the first round trip lands.
   * @param {number} perfNowMs
   * @returns {number}
   */
  posAt(perfNowMs) {
    const off = this.offsetMs()
    return off === null ? -1 : (perfNowMs + off) / 1000
  }
}
