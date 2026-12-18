const axios = require('axios')
const WebSocket = require('ws')
const Max = require('max-api')
const fs = require('fs')
const path = require('path')
const { pathToFileURL } = require('url')

const CONTROLLER_PROTOCOL_VERSION = 1
const CONFIG_FILE = path.join(__dirname, 'config.json')
const TRACK_TIME_INTERVAL_MS = 50
const REGISTRATION_TIMEOUT_MS = 5000
const RECONNECT_MIN_MS = 1000
const RECONNECT_MAX_MS = 10000

let config
let cookie = ''
let clock
let ws
let tracks = []
let performanceName = ''
let selectedIndex = -1
let currentPlayback
let measureTimer
let trackTimeTimer
let registrationTimer
let reconnectTimer
let reconnectDelay = RECONNECT_MIN_MS
let registered = false
let fatal = false

const log = (...args) => Max.post(...args)

const emit = (message) => Max.outlet(message)

const setStatus = (status) => {
  if (typeof status !== 'string') return
  emit(['status', status])
}

const reportError = (error) => {
  const response = error && error.response
  const serverMessage = response && response.data && response.data.message
  const message = typeof serverMessage === 'string' ? serverMessage : error instanceof Error ? error.message : String(error)
  log('Error:', message)
  emit(['error', message])
}

const loadConfig = () => {
  let parsed
  try {
    parsed = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'))
  } catch (err) {
    throw new Error(`Could not read ${CONFIG_FILE}: ${err.message}. Copy config.example.json to config.json.`)
  }
  for (const field of ['serverUrl', 'wsUrl', 'email', 'password', 'performanceId']) {
    if (typeof parsed[field] !== 'string' || !parsed[field]) {
      throw new Error(`config.json is missing a non-empty ${field}.`)
    }
  }
  return {
    ...parsed,
    serverUrl: parsed.serverUrl.replace(/\/+$/, '')
  }
}

const login = async () => {
  const response = await axios.post(
    `${config.serverUrl}/login`,
    { email: config.email, password: config.password },
    { validateStatus: () => true }
  )
  if (response.status !== 200) {
    throw new Error('Login failed. Check email and password in config.json.')
  }
  const setCookies = response.headers['set-cookie'] || []
  cookie = setCookies.map((entry) => entry.split(';')[0]).join('; ')
  if (!cookie.includes('jwt=')) {
    throw new Error('Login did not return a session cookie.')
  }
}

const apiRequest = async (method, endpoint, data) => {
  if (!cookie) await login()
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await axios({
      method,
      url: `${config.serverUrl}${endpoint}`,
      data,
      headers: { Cookie: cookie },
      validateStatus: () => true
    })
    if (response.status < 400) return response.data
    const message = response.data && response.data.message
    const loginExpired = response.status === 401 || (response.status === 403 && !message)
    if (loginExpired && attempt === 0) {
      cookie = ''
      await login()
      continue
    }
    const error = new Error(typeof message === 'string' ? message : `Request failed with status ${response.status}`)
    error.response = response
    throw error
  }
  throw new Error('Request failed after logging in again.')
}

const emitTracks = () => {
  emit(['performance', performanceName])
  emit(['tracklist', 'clear'])
  for (const track of tracks) {
    emit(['tracklist', `append ${track.name}`])
  }
  const index = tracks.findIndex((track) => track._id === (currentPlayback && currentPlayback.trackId))
  if (index !== -1) emit(['playing', index])
}

const refreshPerformance = async () => {
  const data = await apiRequest('get', `/api/performance/${encodeURIComponent(config.performanceId)}/with-tracks`)
  performanceName = data.performance.name
  tracks = data.performance.tracks || []
  if (selectedIndex >= tracks.length) selectedIndex = -1
  emitTracks()
}

const describeTrack = (index) => {
  const track = tracks[index]
  if (!track) return
  selectedIndex = index
  emit(['selected', index])
  emit([
    'trackdetails',
    `set ${track.name} - ${track.mode} - waveform: ${track.waveform} - tts rate: ${track.ttsRate}`
  ])
}

const startMeasureTimer = (intervalMs) => {
  if (measureTimer) clearInterval(measureTimer)
  const sendMeasure = () => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return
    ws.send(JSON.stringify({ message: 'measure', t0: performance.now() }))
  }
  sendMeasure()
  measureTimer = setInterval(sendMeasure, intervalMs)
}

const stopMeasureTimer = () => {
  if (measureTimer) clearInterval(measureTimer)
  measureTimer = undefined
}

const emitTrackTime = () => {
  if (!currentPlayback || !clock) return
  const serverNow = clock.posAt(performance.now())
  if (serverNow < 0) return
  let trackTimeS = currentPlayback.trackTimeS + (serverNow - currentPlayback.serverTime)
  const length = currentPlayback.trackLengthS
  if (length > 0) {
    if (currentPlayback.loop) {
      trackTimeS = ((trackTimeS % length) + length) % length
    } else {
      trackTimeS = Math.min(trackTimeS, length)
    }
  }
  emit(['tracktime', trackTimeS * 1000])
}

const startTrackTimeTimer = () => {
  if (trackTimeTimer) return
  emitTrackTime()
  trackTimeTimer = setInterval(emitTrackTime, TRACK_TIME_INTERVAL_MS)
}

const stopTrackTimeTimer = () => {
  if (trackTimeTimer) clearInterval(trackTimeTimer)
  trackTimeTimer = undefined
}

const stopCurrentPlayback = () => {
  if (!currentPlayback) return
  const trackId = currentPlayback.trackId
  currentPlayback = undefined
  stopTrackTimeTimer()
  emit(['trackstop', trackId])
  emit(['stopped'])
}

const applyPlayback = (playback) => {
  if (!playback || !playback.playing) {
    stopCurrentPlayback()
    return
  }
  if (!currentPlayback || currentPlayback.trackId !== playback.trackId) {
    stopCurrentPlayback()
    currentPlayback = { ...playback }
    const index = tracks.findIndex((track) => track._id === playback.trackId)
    emit(['trackstart', playback.trackId])
    if (index !== -1) {
      selectedIndex = index
      emit(['selected', index])
      emit(['playing', index])
      describeTrack(index)
    }
    startTrackTimeTimer()
  } else {
    currentPlayback = { ...playback }
  }
}

const markRegistered = () => {
  if (registered) return
  registered = true
  reconnectDelay = RECONNECT_MIN_MS
  if (registrationTimer) clearTimeout(registrationTimer)
  registrationTimer = undefined
  setStatus('connected')
}

const handleServerMessage = (raw) => {
  let message
  try {
    message = JSON.parse(raw)
  } catch {
    return
  }
  switch (message.message) {
    case 'measureResponse':
      if (clock) {
        clock.add({
          t0: message.t0,
          serverRecv: message.serverRecv,
          serverSend: message.serverSend,
          t3: performance.now()
        })
      }
      break
    case 'measureConfig':
      if (message.config && typeof message.config.intervalMs === 'number' && message.config.intervalMs > 0) {
        startMeasureTimer(message.config.intervalMs)
      }
      break
    case 'controllerInfo':
      markRegistered()
      applyPlayback(message.controllerInfo && message.controllerInfo.playback)
      break
    case 'controllerRejected':
      fatal = true
      setStatus(`error: ${message.reason || 'controller rejected'}`)
      emit(['error', message.reason || 'Controller rejected.'])
      if (ws) ws.close()
      break
  }
}

const closeSocket = () => {
  if (!ws) return
  const socket = ws
  ws = undefined
  socket.removeAllListeners()
  socket.on('error', () => undefined)
  socket.close()
}

const scheduleReconnect = (reason) => {
  stopMeasureTimer()
  registered = false
  if (registrationTimer) clearTimeout(registrationTimer)
  registrationTimer = undefined
  if (fatal) return
  if (reason) setStatus(`disconnected: ${reason}`)
  else setStatus('disconnected')
  if (reconnectTimer) return
  const delay = reconnectDelay
  reconnectDelay = Math.min(RECONNECT_MAX_MS, reconnectDelay * 2)
  reconnectTimer = setTimeout(async () => {
    reconnectTimer = undefined
    try {
      await refreshPerformance()
      openSocket()
    } catch (err) {
      reportError(err)
      scheduleReconnect('reconnecting')
    }
  }, delay)
}

const openSocket = () => {
  closeSocket()
  const socket = new WebSocket(config.wsUrl, { headers: { Cookie: cookie } })
  ws = socket
  socket.on('open', () => {
    setStatus('connecting')
    socket.send(
      JSON.stringify({
        message: 'isController',
        performanceId: config.performanceId,
        protocolVersion: CONTROLLER_PROTOCOL_VERSION
      })
    )
    registrationTimer = setTimeout(() => {
      if (registered || socket !== ws) return
      setStatus('error: controller registration refused or timed out')
      socket.close()
    }, REGISTRATION_TIMEOUT_MS)
  })
  socket.on('message', (data) => handleServerMessage(data.toString()))
  socket.on('error', (err) => {
    log('WebSocket error:', err.message)
  })
  socket.on('close', (code) => {
    if (socket !== ws) return
    ws = undefined
    scheduleReconnect(`connection closed (${code})`)
  })
}

const connect = async () => {
  await refreshPerformance()
  openSocket()
}

const init = async () => {
  config = loadConfig()
  const sharedClock = await import(pathToFileURL(path.join(__dirname, '..', 'shared', 'serverClock.js')).href)
  clock = new sharedClock.ServerClock()
  log('SADISS Max connector starting')
  await connect()
}

Max.addHandler('getTracks', async () => {
  try {
    await refreshPerformance()
  } catch (err) {
    reportError(err)
  }
})

Max.addHandler('selectTrack', (index) => {
  const parsed = Number(index)
  if (!Number.isInteger(parsed) || !tracks[parsed]) {
    reportError(new Error('Track not found.'))
    return
  }
  describeTrack(parsed)
})

Max.addHandler('startTrack', async () => {
  const track = tracks[selectedIndex]
  if (!track) {
    reportError(new Error('No track selected.'))
    return
  }
  try {
    const result = await apiRequest('post', '/api/track/start', {
      trackId: track._id,
      performanceId: config.performanceId,
      loop: false
    })
    if (result && result.started && result.playback) {
      applyPlayback(result.playback)
    } else {
      setStatus(result && result.data ? result.data : 'Track already running.')
    }
  } catch (err) {
    reportError(err)
  }
})

Max.addHandler('stopTrack', async () => {
  try {
    await apiRequest('post', '/api/track/stop', { performanceId: config.performanceId })
    stopCurrentPlayback()
  } catch (err) {
    reportError(err)
  }
})

init().catch((err) => {
  reportError(err)
  setStatus(`error: ${err.message}`)
})
