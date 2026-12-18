import WebSocket from 'ws'
import { controllerProgressOf, progressOf, runningSessionCount } from './playbackService'
import { PlaybackProgress } from '../playbackSession'
import { logger, reasonOf } from '../tools'
import {
  ClientInfoMessage,
  ControllerInfoMessage,
  ControllerRegistrationMessage,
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
import { SadissWebSocketServer, SadissWebSocket } from '../lib/SadissWebsocket'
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

/**
 * Whether this account may follow the performance as an admin. No when that
 * could not be found out: an operator without a progress bar is better than a
 * stranger with one.
 */
const mayFollow = async (userId: string, performanceId: string) =>
  (await findPerformance(performanceId, visibleTo(userId), `is visible to ${userId}`)) === true

const connectionLog = createConnectionLog(performanceLogFiles, performanceExists)

/**
 * What an admin is given is the state of the room: how many devices are
 * connected, in which voices, and where a running track has got to. That is not
 * public, and the port this arrives on is, so a connection that opened without a
 * login is not made an admin, and one that names a performance follows it only
 * if that account may see it in its performance list.
 */
const registerAdmin = async (wss: SadissWebSocketServer, client: SadissWebSocket, registration: AdminRegistrationMessage) => {
  if (!client.userId) {
    logger.warn(`Refused admin registration from client ${client.id}: the connection carried no valid login`)
    return
  }

  if (registration.performanceId && !(await mayFollow(client.userId, registration.performanceId))) {
    logger.warn(
      `Refused admin registration from client ${client.id}: performance ${registration.performanceId} is not visible to it`
    )
    return
  }

  client.isAdmin = true
  connectionLog.identified(client)

  if (registration.performanceId) {
    client.performanceId = registration.performanceId
    logger.info(`Performance ${client.performanceId}: Client ${client.id} is admin`)
  }

  client.send(JSON.stringify(createAdminInfoMessage(wss, registration.performanceId)))
}

/**
 * An external controller (the Max patch) follows one performance. It needs a
 * login like an admin, may only follow a performance visible to that account,
 * and speaks its own versioned protocol so an old patch is told plainly when the
 * server no longer understands it.
 */
const registerController = async (client: SadissWebSocket, registration: ControllerRegistrationMessage) => {
  if (!client.userId) {
    logger.warn(`Refused controller registration from client ${client.id}: the connection carried no valid login`)
    return
  }

  if (!isSupportedControllerProtocolVersion(registration.protocolVersion)) {
    client.send(JSON.stringify({ message: 'controllerRejected', reason: 'Unsupported controller protocol version.' }))
    logger.warn(
      `Refused controller registration from client ${client.id}: unsupported controller protocol version ${registration.protocolVersion}`
    )
    return
  }

  if (!(await mayFollow(client.userId, registration.performanceId))) {
    logger.warn(
      `Refused controller registration from client ${client.id}: performance ${registration.performanceId} is not visible to it`
    )
    return
  }

  client.isController = true
  client.performanceId = registration.performanceId
  connectionLog.identified(client)

  logger.info(`Performance ${client.performanceId}: Client ${client.id} is controller`)

  client.send(JSON.stringify(measurementService.buildConfigMessage(1)))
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
      logger.info(
        `${client.isAdmin ? 'Admin' : client.isController ? 'Controller' : 'Client'} went quiet and was given up on! id: ${
          client.id
        }`
      )
    },
    (client) => limitsFor(client, options?.quiet ?? LIMITS_FOR_A_QUIET_PEER),
    options?.tickMs ?? DEFAULT_TICK_MS
  )

/** Keeps every admin's view of the room and every controller's playback snapshot up to date. */
const startAdminInfoUpdates = (wss: SadissWebSocketServer, intervalMs: number) => {
  const updates = setInterval(() => {
    for (const client of wss.clients) {
      if (client.isAdmin) {
        client.safeSend(JSON.stringify(createAdminInfoMessage(wss, client.performanceId)))
      } else if (client.isController) {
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
