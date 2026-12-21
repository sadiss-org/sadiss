import { HydratedDocument } from 'mongoose'
import { TrackDocument } from './TrackDocument'
import { SadissPerformanceDocument } from './SadissPerformanceDocument'
import { TrackPerformanceDocument } from './TrackPerformanceDocument'
import { TTSFileObject } from './TtsFileObject'
import { TrackMode } from './TrackMode'
import { TrackSettings } from './TrackSettings'
import { UserDocument } from './UserDocument'
import { Frame } from './Frame'
import { TtsJson } from './TtsJson'
import { PartialChunk } from './PartialChunk'
import { TtsInstructions } from './TtsInstructions'
import {
  MeasurementConfig,
  MeasureMessage,
  MeasureResponseMessage,
  MeasureConfigMessage,
  PhoneReport,
  PhraseReport
} from './Measurement'
import {
  ClientInfoMessage,
  DeviceIdentity,
  CURRENT_PROTOCOL_VERSION,
  SUPPORTED_PROTOCOL_VERSIONS,
  UNVERSIONED_PROTOCOL_VERSION,
  readProtocolVersion
} from './Protocol'
import {
  ControllerInfoMessage,
  ControllerPlayback,
  ControllerRegistrationMessage,
  ControllerRejectedMessage,
  ControllerRejection,
  CURRENT_CONTROLLER_PROTOCOL_VERSION,
  SUPPORTED_CONTROLLER_PROTOCOL_VERSIONS,
  controllerRejectedMessage,
  isSupportedControllerProtocolVersion
} from './Controller'

export type HydratedTrackDocument = HydratedDocument<TrackDocument>
export type HydratedSadissPerformanceDocument = HydratedDocument<SadissPerformanceDocument>
export type HydratedTrackPerformanceDocument = HydratedDocument<TrackPerformanceDocument>
export type HydratedUserDocument = HydratedDocument<UserDocument>

export {
  TrackDocument,
  TrackSettings,
  SadissPerformanceDocument,
  TrackPerformanceDocument,
  TTSFileObject,
  TrackMode,
  UserDocument,
  Frame,
  TtsJson,
  PartialChunk,
  TtsInstructions,
  MeasurementConfig,
  MeasureMessage,
  MeasureResponseMessage,
  MeasureConfigMessage,
  PhoneReport,
  PhraseReport,
  ClientInfoMessage,
  DeviceIdentity,
  CURRENT_PROTOCOL_VERSION,
  SUPPORTED_PROTOCOL_VERSIONS,
  UNVERSIONED_PROTOCOL_VERSION,
  readProtocolVersion,
  ControllerInfoMessage,
  ControllerPlayback,
  ControllerRegistrationMessage,
  ControllerRejectedMessage,
  ControllerRejection,
  CURRENT_CONTROLLER_PROTOCOL_VERSION,
  SUPPORTED_CONTROLLER_PROTOCOL_VERSIONS,
  controllerRejectedMessage,
  isSupportedControllerProtocolVersion
}
