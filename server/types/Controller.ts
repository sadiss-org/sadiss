/**
 * Wire protocol for an external controller, such as the Max patch.
 *
 * It is versioned separately from the phone protocol in Protocol.ts: the Max
 * patch is installed outside the server deploy, so a server change must be able
 * to tell an old controller apart instead of silently reshaping its messages.
 */

/** The controller protocol version the server speaks. */
export const CURRENT_CONTROLLER_PROTOCOL_VERSION = 1

/** Every controller version this server accepts. */
export const SUPPORTED_CONTROLLER_PROTOCOL_VERSIONS: readonly number[] = [1]

/** Whether the server understands a controller announcing `version`. */
export const isSupportedControllerProtocolVersion = (version: number) => SUPPORTED_CONTROLLER_PROTOCOL_VERSIONS.includes(version)

/** Client -> server: an external controller asking to follow a performance. */
export interface ControllerRegistrationMessage {
  message: 'isController'
  performanceId: string
  protocolVersion: number
}

/** Server -> client: the controller protocol version is not supported. */
export interface ControllerRejectedMessage {
  message: 'controllerRejected'
  reason: string
}

/**
 * Where a performance's playback is at `serverTime`, for a controller that
 * derives the current track time with its own synced copy of the server clock.
 */
export type ControllerPlayback =
  | { playing: false }
  | {
      playing: true
      trackId: string
      loop: boolean
      /** Server epoch time, in seconds, when this snapshot was taken. */
      serverTime: number
      /** Track position, in seconds, at `serverTime`; negative during the chunk lead. */
      trackTimeS: number
      /** The track's played length, in seconds, that a looping track wraps at. */
      trackLengthS: number
    }

/** Server -> client: where the performance a controller follows has got to. */
export interface ControllerInfoMessage {
  message: 'controllerInfo'
  controllerInfo: {
    playback: ControllerPlayback
  }
}
