import WebSocket from 'ws'
import { controllerProgressOf, progressOf, runningSessionCount } from './playbackService'
import { PlaybackProgress } from '../playbackSession'
import { logger, reasonOf } from '../tools'
import {
  ClientInfoMessage,
  ControllerInfoMessage,
  ControllerRegistrationMessage,
  controllerRejectedMessage,
  CURRENT_PROTOCOL_VERSION,
  isSupportedControllerProtocolVersion,
  readProtocolVersion
} from '../types'
import { measurementService } from './measurement'
import { PROTOCOL_VERSION_WITH_REPORTS } from './measurementService'
import { performanceLogFiles } from './performanceLogFiles'
import { createConnectionLog } from './connectionLog'
import { startHealthSampler } from '../lib/serverHealth'
import { v4 as uuidv4 } from 'uuid'
import { ConnectionRole, SadissWebSocketServer, SadissWebSocket } from '../lib/SadissWebsocket'
import { AdminRegistrationMessage, readInboundMessage } from '../lib/inboundMessage'
import { authenticatedUserId } from '../lib/adminAuth'
import { objectIdFrom } from '../lib/objectId'
import { SadissPerformance } from '../models/sadissPerformance'
import { visibleTo } from './access'
import {
  DEFAULT_TICK_MS,
  LIMITS_FOR_A_QUIET_PEER,
  limitsForReportingEvery,
  LivenessLimits,
  startHeartbeat
} from '../lib/heartbeat'

/**
 * How often each admin is told the state of the room and of its performance.
 *
 * This is the admin's only source of truth, so it runs at the granularity the
 * progress bar needs rather than at a polling interval: every push is the whole
 * state, and a lost one costs a second.
 */
const ADMIN_INFO_INTERVAL_MS = 1000

/** How each role is named in the server's console. */
const ROLE_NAMES: Record<ConnectionRole, string> = { device: 'Client', admin: 'Admin', controller: 'Controller' }

/** How often the server's health is sampled into the server-wide log. */
const HEALTH_EVERY_MS = 5000

interface HeartbeatOptions {
  /** How often the connections are looked at. */
  tickMs: number
  /** How long a peer that only answers pings may stay silent. */
  quiet: LivenessLimits
}

interface WebSocketServerOptions {
  /** How closely connections are watched for liveness. */
  heartbeat?: HeartbeatOptions
  /** How often each admin is told the state of the room. */
  adminInfoIntervalMs?: number
  /** How often the server's health is written to the server-wide log. */
  healthEveryMs?: number
}

/**
 * Starts a WebSocket server on the specified port.
 * @param port The port number to listen on. If not provided, a random port will be used.
 * @returns The WebSocket server instance.
 */
export const startWebSocketServer = (port = 0, options: WebSocketServerOptions = {}) => {
  const wss = new SadissWebSocketServer({ port })

  watchConnections(wss, options.heartbeat)
  startAdminInfoUpdates(wss, options.adminInfoIntervalMs ?? ADMIN_INFO_INTERVAL_MS)
  const stopHealthSampler = startHealthSampler({
    everyMs: options.healthEveryMs ?? HEALTH_EVERY_MS,
    sockets: () => wss.clients.size,
    write: (record) => performanceLogFiles.server.write(record)
  })
  wss.on('close', stopHealthSampler)

  wss.on('connection', (client, request) => {
    request.socket.setKeepAlive(true, 60000) // Might help with idle connections. Main mechanism is the heartbeat.

    // Assign id to new connection, needed for nonChoir partial distribution
    client.id = uuidv4()
    client.userId = authenticatedUserId(request)
    logger.info(`New client connected! Assigned id: ${client.id} Total clients: ${wss.clients.size}`)

    setupClientEventHandlers(wss, client)
    connectionLog.opened(client)
  })

  return wss
}

const setupClientEventHandlers = (wss: SadissWebSocketServer, client: SadissWebSocket) => {
  client.on('pong', handlePong(client))
  // ws reports a frame it cannot read, such as invalid UTF-8 or one over the
  // size limit, as an error, and closes the socket itself. Without a listener
  // the error would end the process.
  client.on('error', (err) =>
    logger.warn(`Closed client ${client.id}, which sent a frame that could not be read: ${err.message}`)
  )
  client.onclose = handleClose(client)
  client.onmessage = handleMessage(wss, client)
}

/**
 * Handles one frame from a client. Anyone can open a socket, and nothing above
 * this catches what it throws, so a failure here would end the process and drop
 * every phone. It costs the one frame instead, and is logged.
 */
const handleMessage = (wss: SadissWebSocketServer, client: SadissWebSocket) => (event: WebSocket.MessageEvent) => {
  client.lastSeenAt = Date.now()

  try {
    const parsed = readInboundMessage(event.data.toString(), (message) =>
      connectionLog.write(client, { type: 'malformedMessage', message })
    )
    if (!parsed) {
      return
    }

    logger.debug(`Received message from ws client: ${parsed.message}`)

    switch (parsed.message) {
      case 'clientInfo':
        registerDevice(client, parsed)
        break
      case 'measure':
        client.reportsRegularly = true
        measurementService.handleMeasure(client, parsed)
        // After the answer, so the round trip never waits on the log.
        // Only from a phone that said in its handshake that it speaks a version that reports, so a
        // socket that never introduced itself cannot fill the log.
        if (parsed.report && client.protocolVersion >= PROTOCOL_VERSION_WITH_REPORTS) {
          connectionLog.write(client, { type: 'phone', deviceId: client.device?.id ?? null, ...parsed.report })
        }
        break
      case 'isAdmin':
        registerAdmin(wss, client, parsed).catch((err: unknown) => logHandlingFailure(client, err))
        break
      case 'isController':
        registerController(client, parsed).catch((err: unknown) => logHandlingFailure(client, err))
        break
    }
  } catch (err) {
    logHandlingFailure(client, err)
  }
}

const logHandlingFailure = (client: SadissWebSocket, err: unknown) => {
  logger.error(`Dropped a message from ${client.id} whose handling failed: ${reasonOf(err)}`)
}

const registerDevice = (client: SadissWebSocket, clientInfo: ClientInfoMessage) => {
  // An admin or controller follows only a performance its login was checked
  // against, and a device registration would move it to another without that
  // check, so a connection keeps the role it registered with.
  if (client.role !== 'device') {
    logger.warn(`Refused device registration from client ${client.id}: it already registered as ${client.role}`)
    return
  }

  client.choirId = clientInfo.clientId
  client.ttsLang = clientInfo.ttsLang
  client.performanceId = clientInfo.performanceId
  client.protocolVersion = readProtocolVersion(clientInfo)
  client.device = clientInfo.device

  logger.info(
    `Performance ${client.performanceId}: Client ${client.id} registered with choir id ${client.choirId}, TTS lang ${client.ttsLang.iso} and protocol version ${client.protocolVersion}`
  )

  client.send('clientInfoReceived')
  // Tell the device how often to run the clock-sync round trip.
  client.send(JSON.stringify(measurementService.buildConfigMessage(client.protocolVersion)))

  connectionLog.identified(client)
}

/**
 * Whether a performance with this id matching `filter` exists, or undefined
 * when the database could not say. `what` names the check in the console
 * message for a failed lookup.
 */
const findPerformance = async (performanceId: string, filter: object, what: string) => {
  // Mongo also matches other spellings of the same id, which would each name a file of their own.
  if (!objectIdFrom(performanceId)) return false

  try {
    return !!(await SadissPerformance.exists({ _id: performanceId, ...filter }))
  } catch (err) {
    logger.error(`Failed checking whether performance ${performanceId} ${what}: ${reasonOf(err)}`)
    return undefined
  }
}

/** Whether the performance a device named exists, for its records to go to that performance's file. */
const performanceExists = (performanceId: string) => findPerformance(performanceId, {}, 'exists')

/** Why a connection may not follow a performance as an admin or controller. */
type FollowRefusal = 'noLogin' | 'notVisible' | 'unavailable'

const FOLLOW_REFUSAL_LOG: Record<FollowRefusal, string> = {
  noLogin: 'the connection carried no valid login',
  notVisible: 'the performance is not visible to it',
  unavailable: 'whether the performance is visible to it could not be checked'
}

/**
 * Why this connection may not follow the performance, or undefined when it may:
 * it needs a login, and the performance must be in that account's performance
 * list. Refused when that could not be found out: an operator without a
 * progress bar is better than a stranger with one. Without a performance, only
 * the login is checked.
 */
const refusalToFollow = async (client: SadissWebSocket, performanceId?: string): Promise<FollowRefusal | undefined> => {
  if (!client.userId) return 'noLogin'
  if (!performanceId) return undefined
  const visible = await findPerformance(performanceId, visibleTo(client.userId), `is visible to ${client.userId}`)
  if (visible === undefined) return 'unavailable'
  return visible ? undefined : 'notVisible'
}

const logRefusal = (role: string, client: SadissWebSocket, performanceId: string | undefined, reason: string) =>
  logger.warn(`Refused ${role} registration from client ${client.id} for performance ${performanceId ?? 'none'}: ${reason}`)

const connectionLog = createConnectionLog(performanceLogFiles, performanceExists)

/**
 * What an admin is given is the state of the room: how many devices are
 * connected, in which voices, and where a running track has got to. That is not
 * public, and the port this arrives on is, so a connection that opened without a
 * login is not made an admin, and one that names a performance follows it only
 * if that account may see it in its performance list.
 */
const registerAdmin = async (wss: SadissWebSocketServer, client: SadissWebSocket, registration: AdminRegistrationMessage) => {
  const refusal = await refusalToFollow(client, registration.performanceId)
  if (refusal) {
    logRefusal('admin', client, registration.performanceId, FOLLOW_REFUSAL_LOG[refusal])
    return
  }

  client.role = 'admin'
  connectionLog.identified(client)

  if (registration.performanceId) {
    client.performanceId = registration.performanceId
    logger.info(`Performance ${client.performanceId}: Client ${client.id} is admin`)
  }

  client.send(JSON.stringify(createAdminInfoMessage(wss, registration.performanceId)))
}

/**
 * An external controller (the Max patch) follows one performance, under the
 * same rule as an admin. Unlike an admin it is told why it was refused, because
 * it runs unattended: it needs to know whether to try again or to stop and ask
 * for its config to be fixed. It speaks its own versioned protocol so an old
 * patch is told plainly when the server no longer understands it.
 */
const registerController = async (client: SadissWebSocket, registration: ControllerRegistrationMessage) => {
  const { performanceId, protocolVersion } = registration
  if (!isSupportedControllerProtocolVersion(protocolVersion)) {
    client.send(JSON.stringify(controllerRejectedMessage('unsupportedVersion')))
    logRefusal('controller', client, performanceId, `unsupported controller protocol version ${protocolVersion}`)
    return
  }

  const refusal = await refusalToFollow(client, performanceId)
  if (refusal) {
    client.send(JSON.stringify(controllerRejectedMessage(refusal)))
    logRefusal('controller', client, performanceId, FOLLOW_REFUSAL_LOG[refusal])
    return
  }

  client.role = 'controller'
  client.performanceId = registration.performanceId
  connectionLog.identified(client)

  logger.info(`Performance ${client.performanceId}: Client ${client.id} is controller`)

  client.send(JSON.stringify(measurementService.buildControllerConfigMessage()))
  client.send(JSON.stringify(createControllerInfoMessage(client.performanceId)))
}

const handleClose = (client: SadissWebSocket) => (event: WebSocket.CloseEvent) => {
  logger.info(`Client has disconnected! id: ${client.id}`)

  connectionLog.write(client, { type: 'disconnect', reason: client.closeReason, code: event.code })
}

const handlePong = (client: SadissWebSocket) => () => {
  client.lastSeenAt = Date.now()
}

/**
 * How long this connection may stay silent.
 *
 * A device that has run a clock-sync round trip has shown it reports on the
 * cadence the server set, so it is judged against that. Everything else — an
 * admin, or a device from a build that does not run clock sync — says nothing
 * until it is pinged, and is given the longer grace that needs.
 */
const limitsFor = (client: SadissWebSocket, quiet: LivenessLimits) =>
  client.reportsRegularly ? limitsForReportingEvery(measurementService.reportingIntervalMs()) : quiet

const watchConnections = (wss: SadissWebSocketServer, options?: HeartbeatOptions) =>
  startHeartbeat(
    () => wss.clients,
    (client) => {
      // The socket is already terminated, but ws reports the close only on a
      // later tick, so the reason set here is the one the close handler reads.
      client.closeReason = 'heartbeat'
      logger.info(`${ROLE_NAMES[client.role]} went quiet and was given up on! id: ${client.id}`)
    },
    (client) => limitsFor(client, options?.quiet ?? LIMITS_FOR_A_QUIET_PEER),
    options?.tickMs ?? DEFAULT_TICK_MS
  )

/** Keeps every admin's view of the room and every controller's playback snapshot up to date. */
const startAdminInfoUpdates = (wss: SadissWebSocketServer, intervalMs: number) => {
  const updates = setInterval(() => {
    for (const client of wss.clients) {
      if (client.role === 'admin') {
        client.safeSend(JSON.stringify(createAdminInfoMessage(wss, client.performanceId)))
      } else if (client.role === 'controller') {
        client.safeSend(JSON.stringify(createControllerInfoMessage(client.performanceId)))
      }
    }
  }, intervalMs)

  // Don't let these updates alone keep the process alive: in production the HTTP/WS
  // server holds it open, but once those close (e.g. after a test run) the process
  // should be free to exit instead of hanging on this timer.
  updates.unref()

  return updates
}

const createAdminInfoMessage = (wss: SadissWebSocketServer, adminPerformanceId?: string) => {
  interface AdminInfo {
    activePerformancesCount: number
    connectedClientsCount: number
    serverProtocolVersion: number
    clientsConnectedToPerformanceByChoirId?: Record<string, number>
    clientsConnectedToPerformanceByProtocolVersion?: Record<string, number>
    playback?: PlaybackProgress
  }

  const adminInfo: AdminInfo = {
    activePerformancesCount: runningSessionCount(),
    connectedClientsCount: wss.clients.size,
    serverProtocolVersion: CURRENT_PROTOCOL_VERSION
  }

  if (adminPerformanceId) {
    const clientsConnectedToPerformance = Array.from(wss.clients).filter(
      (client) => client.performanceId === adminPerformanceId && client.choirId >= 0
    )

    adminInfo.clientsConnectedToPerformanceByChoirId = countBy(clientsConnectedToPerformance, (client) => client.choirId)
    adminInfo.clientsConnectedToPerformanceByProtocolVersion = countBy(
      clientsConnectedToPerformance,
      (client) => client.protocolVersion
    )

    // An admin that named a performance asked where it has got to, so silence is
    // not an answer: nothing playing has to be said, or a view left showing a
    // finished track has nothing to correct it.
    adminInfo.playback = progressOf(adminPerformanceId)
  }

  return {
    message: 'adminInfo',
    adminInfo
  }
}

const createControllerInfoMessage = (performanceId: string): ControllerInfoMessage => ({
  message: 'controllerInfo',
  controllerInfo: {
    playback: controllerProgressOf(performanceId, Date.now() / 1000)
  }
})

/** Groups clients by a key and returns how many fall into each. */
const countBy = (clients: SadissWebSocket[], key: (client: SadissWebSocket) => number) =>
  clients.reduce((acc, client) => {
    acc[key(client)] = (acc[key(client)] || 0) + 1
    return acc
  }, {} as Record<string, number>)
