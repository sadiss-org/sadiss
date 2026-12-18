import WebSocket from 'ws'
import { afterEach, describe, expect, it } from 'vitest'
import { Types } from 'mongoose'
import { startWebSocketServer } from '../services/webSocketService'
import { SadissWebSocketServer } from '../lib/SadissWebsocket'
import { agent, authCookie } from './setupTests'
import { createTestPerformance, createTestTrack } from './testUtils'
import { SadissPerformance } from '../models/sadissPerformance'

const PUSH_INTERVAL_MS = 30

let servers: SadissWebSocketServer[] = []
let sockets: WebSocket[] = []

afterEach(() => {
  sockets.forEach((socket) => socket.close())
  servers.forEach((server) => server.close())
  sockets = []
  servers = []
})

const portOf = (server: SadissWebSocketServer) => (server.address() as WebSocket.AddressInfo).port

/** Opens a socket, optionally with a login cookie, and records every JSON frame it is sent. */
const connect = async (server: SadissWebSocketServer, cookie?: string) => {
  const socket = new WebSocket(`ws://localhost:${portOf(server)}/`, cookie ? { headers: { cookie } } : {})
  sockets.push(socket)
  const messages: any[] = []
  socket.on('message', (data) => {
    try {
      messages.push(JSON.parse(data.toString()))
    } catch {
      // Non-JSON control frames are irrelevant here.
    }
  })
  await new Promise((resolve) => socket.on('open', resolve))
  return { socket, messages }
}

const settle = (ms = 300) => new Promise((resolve) => setTimeout(resolve, ms))

const fastPushingServer = () => {
  const server = startWebSocketServer(0, { adminInfoIntervalMs: PUSH_INTERVAL_MS })
  servers.push(server)
  return server
}

const registerController = (socket: WebSocket, performanceId: string, protocolVersion = 1) => {
  socket.send(JSON.stringify({ message: 'isController', performanceId, protocolVersion }))
}

describe('registering a controller', () => {
  it('is refused when the connection carried no login', async () => {
    const performanceId = String(await createTestPerformance(false))
    const server = fastPushingServer()
    const { socket, messages } = await connect(server)

    registerController(socket, performanceId)
    await settle()

    expect(messages.filter((message) => message.message !== 'controllerRejected')).toEqual([])
  })

  it("is refused for someone else's private performance", async () => {
    const performance = await SadissPerformance.create({ name: 'not mine', creator: new Types.ObjectId(), isPublic: false })
    const server = fastPushingServer()
    const { socket, messages } = await connect(server, authCookie)

    registerController(socket, String(performance._id))
    await settle()

    expect(messages).toEqual([])
  })

  it("is granted for someone else's public performance", async () => {
    const performance = await SadissPerformance.create({ name: 'public', creator: new Types.ObjectId(), isPublic: true })
    const server = fastPushingServer()
    const { socket, messages } = await connect(server, authCookie)

    registerController(socket, String(performance._id))
    await settle()

    expect(messages.some((message) => message.message === 'controllerInfo')).toBe(true)
  })

  it('sends the clock-sync config and a first playback snapshot on registration', async () => {
    const performanceId = String(await createTestPerformance(false))
    const server = fastPushingServer()
    const { socket, messages } = await connect(server, authCookie)

    registerController(socket, performanceId)
    await settle()

    expect(messages).toContainEqual(
      expect.objectContaining({
        message: 'measureConfig',
        config: expect.objectContaining({ intervalMs: expect.any(Number) })
      })
    )
    expect(messages).toContainEqual({
      message: 'controllerInfo',
      controllerInfo: { playback: { playing: false } }
    })
  })

  it('rejects an unsupported controller protocol version', async () => {
    const performanceId = String(await createTestPerformance(false))
    const server = fastPushingServer()
    const { socket, messages } = await connect(server, authCookie)

    registerController(socket, performanceId, 99)
    await settle()

    expect(messages).toEqual([{ message: 'controllerRejected', reason: 'Unsupported controller protocol version.' }])
  })

  it('answers clock-sync pings from a registered controller', async () => {
    const performanceId = String(await createTestPerformance(false))
    const server = fastPushingServer()
    const { socket, messages } = await connect(server, authCookie)

    registerController(socket, performanceId)
    await settle()
    socket.send(JSON.stringify({ message: 'measure', t0: 1234 }))
    await settle()

    expect(messages).toContainEqual(
      expect.objectContaining({ message: 'measureResponse', t0: 1234, serverRecv: expect.any(Number) })
    )
  })
})

describe('what a controller is sent while a performance plays', () => {
  it('pushes playback snapshots every interval, including the time anchor', async () => {
    const track = await createTestTrack('partials')
    const performanceId = await createTestPerformance()
    await agent
      .post('/api/add-tracks-to-performance')
      .send({ trackIds: [track._id], performanceId })
      .expect(201)
    const server = fastPushingServer()
    const { socket, messages } = await connect(server, authCookie)

    registerController(socket, String(performanceId))
    await settle()

    try {
      await agent.post('/api/track/start').send({ trackId: track._id, performanceId }).expect(200)
      await settle(PUSH_INTERVAL_MS * 4)

      const playing = messages
        .filter((message) => message.message === 'controllerInfo' && message.controllerInfo.playback.playing)
        .map((message) => message.controllerInfo.playback)
      expect(playing.length).toBeGreaterThan(0)
      expect(playing.at(-1)).toMatchObject({
        playing: true,
        trackId: String(track._id),
        loop: false,
        trackLengthS: expect.any(Number),
        serverTime: expect.any(Number),
        trackTimeS: expect.any(Number)
      })
    } finally {
      await agent.post('/api/track/stop').send({ performanceId })
    }
  })

  it('sends controller updates only to controllers of that performance', async () => {
    const track = await createTestTrack('partials')
    const performanceId = await createTestPerformance()
    const otherPerformanceId = await createTestPerformance()
    await agent
      .post('/api/add-tracks-to-performance')
      .send({ trackIds: [track._id], performanceId })
      .expect(201)
    const server = fastPushingServer()

    const admin = await connect(server, authCookie)
    admin.socket.send(JSON.stringify({ message: 'isAdmin', performanceId: String(performanceId) }))
    const controller = await connect(server, authCookie)
    registerController(controller.socket, String(performanceId))
    const otherController = await connect(server, authCookie)
    registerController(otherController.socket, String(otherPerformanceId))
    await settle()

    try {
      await agent.post('/api/track/start').send({ trackId: track._id, performanceId }).expect(200)
      await settle(PUSH_INTERVAL_MS * 4)

      expect(admin.messages.filter((message) => message.message === 'controllerInfo')).toEqual([])
      expect(
        controller.messages.some(
          (message) => message.message === 'controllerInfo' && message.controllerInfo.playback.playing === true
        )
      ).toBe(true)
      expect(
        otherController.messages.every(
          (message) => message.message !== 'controllerInfo' || message.controllerInfo.playback.playing === false
        )
      ).toBe(true)
    } finally {
      await agent.post('/api/track/stop').send({ performanceId })
    }
  })

  it('does not send chunks or start announcements to a controller', async () => {
    const track = await createTestTrack('partials')
    const performanceId = await createTestPerformance()
    await agent
      .post('/api/add-tracks-to-performance')
      .send({ trackIds: [track._id], performanceId })
      .expect(201)
    const server = fastPushingServer()
    const { socket, messages } = await connect(server, authCookie)
    registerController(socket, String(performanceId))
    await settle()

    try {
      await agent.post('/api/track/start').send({ trackId: track._id, performanceId }).expect(200)
      await settle(1500)

      const deviceFrames = messages.filter((message) => message.start === true || message.startTime !== undefined)
      expect(deviceFrames).toEqual([])
    } finally {
      await agent.post('/api/track/stop').send({ performanceId })
    }
  })
})

describe('the start-track response', () => {
  it('says it started and carries the playback snapshot', async () => {
    const track = await createTestTrack('partials')
    const performanceId = await createTestPerformance()
    await agent
      .post('/api/add-tracks-to-performance')
      .send({ trackIds: [track._id], performanceId })
      .expect(201)

    try {
      const res = await agent.post('/api/track/start').send({ trackId: track._id, performanceId }).expect(200)

      expect(res.body).toMatchObject({
        data: 'Track started.',
        started: true,
        playback: {
          playing: true,
          trackId: String(track._id),
          loop: false,
          serverTime: expect.any(Number),
          trackTimeS: expect.any(Number),
          trackLengthS: expect.any(Number)
        }
      })
    } finally {
      await agent.post('/api/track/stop').send({ performanceId })
    }
  })

  it('says it did not start when the performance is already playing, with no other track snapshot', async () => {
    const track = await createTestTrack('partials')
    const performanceId = await createTestPerformance()
    await agent
      .post('/api/add-tracks-to-performance')
      .send({ trackIds: [track._id], performanceId })
      .expect(201)

    try {
      await agent.post('/api/track/start').send({ trackId: track._id, performanceId }).expect(200)
      const res = await agent.post('/api/track/start').send({ trackId: track._id, performanceId }).expect(200)

      expect(res.body).toEqual({ data: 'Track already running.', started: false })
    } finally {
      await agent.post('/api/track/stop').send({ performanceId })
    }
  })
})
