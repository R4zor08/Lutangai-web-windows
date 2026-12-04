import crypto from 'node:crypto'

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const MAX_RUNNERS = 8
const MAX_PAYLOAD_BYTES = 65536
const GRACE_MS = 25000

function isObj(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

export function normalizeRoomCode(raw) {
  return String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 5)
}

function makeRoomCode(existing) {
  for (let attempt = 0; attempt < 32; attempt++) {
    let code = ''
    for (let i = 0; i < 5; i++) {
      code += CODE_CHARS[crypto.randomInt(0, CODE_CHARS.length)]
    }
    if (!existing.has(code)) return code
  }
  throw new Error('Could not allocate unique room code')
}

function sendJson(ws, payload) {
  if (!ws || ws.readyState !== 1) return false
  try {
    ws.send(JSON.stringify(payload))
    return true
  } catch {
    return false
  }
}

/**
 * Manages WebSocket-relayed game rooms on /ws for offline LAN and server-assisted
 * multiplayer without external STUN/TURN or WebRTC ICE requirements.
 */
export function createRoomRelay({ wss, log = () => {}, warn = () => {}, idleRoomMs = 15 * 60 * 1000 }) {
  const rooms = new Map()
  const clients = new Map() // ws -> { id, roomCode, isHost, token, alive }

  function closeRoom(code, reason = 'The host closed the room.') {
    const room = rooms.get(code)
    if (!room) return
    rooms.delete(code)
    for (const timer of room.grace.values()) clearTimeout(timer)
    room.grace.clear()
    for (const guest of room.guests.values()) {
      sendJson(guest.ws, { type: 'host-closed', reason })
      const meta = clients.get(guest.ws)
      if (meta) meta.roomCode = null
      try {
        guest.ws.close(1000, 'Room closed')
      } catch {}
    }
    room.guests.clear()
    room.tokens.clear()
    if (room.hostWs) {
      const hmeta = clients.get(room.hostWs)
      if (hmeta) hmeta.roomCode = null
    }
    log(`[ws] room ${code} closed (${reason})`)
  }

  function detachClient(ws) {
    const meta = clients.get(ws)
    if (!meta) return
    clients.delete(ws)
    if (!meta.roomCode) return
    const room = rooms.get(meta.roomCode)
    if (!room) return

    if (meta.isHost && room.hostWs === ws) {
      closeRoom(room.code, 'The host disconnected.')
      return
    }

    const entry = room.guests.get(meta.id)
    if (!entry || entry.ws !== ws) return
    entry.ws = null

    if (room.racing && meta.token) {
      sendJson(room.hostWs, { type: 'peer-close', id: meta.id, transient: true })
      const oldTimer = room.grace.get(meta.id)
      if (oldTimer) clearTimeout(oldTimer)
      room.grace.set(
        meta.id,
        setTimeout(() => {
          room.grace.delete(meta.id)
          const cur = room.guests.get(meta.id)
          if (cur && !cur.ws) {
            room.guests.delete(meta.id)
            if (cur.token) room.tokens.delete(cur.token)
            sendJson(room.hostWs, { type: 'peer-close', id: meta.id, transient: false })
          }
        }, GRACE_MS),
      )
      return
    }

    room.guests.delete(meta.id)
    if (meta.token) room.tokens.delete(meta.token)
    sendJson(room.hostWs, { type: 'peer-close', id: meta.id, transient: false })
  }

  function handleMessage(ws, raw) {
    const meta = clients.get(ws)
    if (!meta) return

    const byteLen = typeof raw === 'string' ? Buffer.byteLength(raw) : raw.byteLength ?? raw.length ?? 0
    if (byteLen > MAX_PAYLOAD_BYTES) {
      warn(`[ws] oversized payload (${byteLen} B) from ${meta.id ?? 'anon'}`)
      sendJson(ws, { type: 'ws-error', reason: 'payload-too-large', message: 'Message exceeded size limit.' })
      ws.close(1009, 'Message too big')
      return
    }

    let msg
    try {
      msg = JSON.parse(raw.toString())
    } catch {
      warn(`[ws] malformed JSON from ${meta.id ?? 'anon'}`)
      sendJson(ws, { type: 'ws-error', reason: 'bad-json', message: 'Invalid JSON payload.' })
      return
    }

    if (!isObj(msg) || typeof msg.type !== 'string') return

    if (msg.type === 'ws-ping') {
      sendJson(ws, { type: 'ws-pong', t0: typeof msg.t0 === 'number' ? msg.t0 : Date.now() })
      return
    }

    if (msg.type === 'create') {
      if (meta.roomCode) detachKeepSocket(ws, meta)
      const requested = normalizeRoomCode(msg.code)
      const code = requested.length === 5 && !rooms.has(requested) ? requested : makeRoomCode(rooms)
      const selfId = `ws-${crypto.randomUUID().slice(0, 8)}`
      const room = {
        code,
        hostId: selfId,
        hostWs: ws,
        guests: new Map(),
        tokens: new Map(),
        grace: new Map(),
        racing: false,
        createdAt: Date.now(),
        lastActiveAt: Date.now(),
      }
      rooms.set(code, room)
      meta.id = selfId
      meta.roomCode = code
      meta.isHost = true
      meta.token = ''
      sendJson(ws, { type: 'room-created', code, selfId })
      log(`[ws] + room ${code} host=${selfId} (${rooms.size} rooms)`)
      return
    }

    if (msg.type === 'join') {
      if (meta.roomCode) detachKeepSocket(ws, meta)
      const code = normalizeRoomCode(msg.code)
      const room = rooms.get(code)
      if (!room || !room.hostWs || room.hostWs.readyState !== 1) {
        sendJson(ws, { type: 'ws-error', reason: 'not-found', code, message: `No room with code ${code}.` })
        return
      }
      room.lastActiveAt = Date.now()
      const token = typeof msg.token === 'string' && msg.token.length <= 80 ? msg.token : ''
      const prevId = token ? room.tokens.get(token) : undefined

      if (prevId && room.guests.has(prevId)) {
        const timer = room.grace.get(prevId)
        if (timer) clearTimeout(timer)
        room.grace.delete(prevId)
        const existing = room.guests.get(prevId)
        const oldWs = existing?.ws
        if (oldWs && oldWs !== ws) {
          const oldMeta = clients.get(oldWs)
          if (oldMeta) oldMeta.roomCode = null
          try {
            oldWs.close(1000, 'Replaced by reconnect')
          } catch {}
        }
        room.guests.set(prevId, { ws, id: prevId, token })
        meta.id = prevId
        meta.roomCode = code
        meta.isHost = false
        meta.token = token
        sendJson(ws, { type: 'joined', code, selfId: prevId, hostId: room.hostId, reconnected: true })
        sendJson(room.hostWs, { type: 'peer-open', id: prevId, reconnected: true })
        log(`[ws] ~ rejoin ${prevId} -> room ${code}`)
        return
      }

      if (room.racing) {
        sendJson(ws, { type: 'ws-error', reason: 'busy', code, message: 'A race is running in that room.' })
        return
      }

      if (room.guests.size + 1 >= MAX_RUNNERS) {
        sendJson(ws, { type: 'ws-error', reason: 'full', code, message: 'That room is full.' })
        return
      }

      const selfId = `ws-${crypto.randomUUID().slice(0, 8)}`
      room.guests.set(selfId, { ws, id: selfId, token })
      if (token) room.tokens.set(token, selfId)
      meta.id = selfId
      meta.roomCode = code
      meta.isHost = false
      meta.token = token
      sendJson(ws, { type: 'joined', code, selfId, hostId: room.hostId, reconnected: false })
      sendJson(room.hostWs, { type: 'peer-open', id: selfId, reconnected: false })
      log(`[ws] + guest ${selfId} -> room ${code} (${room.guests.size + 1} peers)`)
      return
    }

    if (msg.type === 'host-close') {
      if (!meta.isHost || !meta.roomCode) return
      closeRoom(meta.roomCode, typeof msg.reason === 'string' ? msg.reason : 'The host closed the room.')
      return
    }

    if (msg.type === 'room-state') {
      if (!meta.isHost || !meta.roomCode) return
      const room = rooms.get(meta.roomCode)
      if (!room) return
      room.lastActiveAt = Date.now()
      room.racing = Boolean(msg.racing)
      return
    }

    if (msg.type === 'relay') {
      if (!meta.roomCode || !isObj(msg.data) || typeof msg.data.type !== 'string') return
      const room = rooms.get(meta.roomCode)
      if (!room) return
      room.lastActiveAt = Date.now()

      if (meta.isHost) {
        if (msg.data.type === 'start') room.racing = true
        else if (msg.data.type === 'roster' && typeof msg.data.racing === 'boolean') room.racing = msg.data.racing

        const envelope = { type: 'relay', from: room.hostId, data: msg.data }
        if (typeof msg.to === 'string') {
          const target = room.guests.get(msg.to)
          if (target?.ws) sendJson(target.ws, envelope)
        } else {
          for (const guest of room.guests.values()) {
            if (guest.ws) sendJson(guest.ws, envelope)
          }
        }
        return
      }

      // Guests may only speak to the host and cannot spoof `from`
      sendJson(room.hostWs, { type: 'relay', from: meta.id, data: msg.data })
    }
  }

  function detachKeepSocket(ws, meta) {
    const code = meta.roomCode
    if (!code) return
    const room = rooms.get(code)
    if (!room) {
      meta.roomCode = null
      return
    }
    if (meta.isHost && room.hostWs === ws) {
      closeRoom(code, 'The host left the room.')
    } else {
      room.guests.delete(meta.id)
      if (meta.token) room.tokens.delete(meta.token)
      sendJson(room.hostWs, { type: 'peer-close', id: meta.id, transient: false })
      meta.roomCode = null
    }
  }

  wss.on('connection', (ws) => {
    clients.set(ws, { id: null, roomCode: null, isHost: false, token: '', alive: true })
    ws.on('pong', () => {
      const m = clients.get(ws)
      if (m) m.alive = true
    })
    ws.on('message', (data) => handleMessage(ws, data))
    ws.on('close', () => detachClient(ws))
    ws.on('error', (err) => {
      warn(`[ws] socket error: ${err?.message ?? err}`)
      detachClient(ws)
    })
  })

  wss.on('error', (err) => {
    warn(`[ws] server error: ${err?.message ?? err}`)
  })

  const heartbeat = setInterval(() => {
    for (const [ws, meta] of clients) {
      if (!meta.alive) {
        warn(`[ws] heartbeat timeout for ${meta.id ?? 'anon'}`)
        detachClient(ws)
        ws.terminate()
        continue
      }
      meta.alive = false
      try {
        ws.ping()
      } catch {}
    }
  }, 15000)
  heartbeat.unref?.()

  const reaper = setInterval(() => {
    const cutoff = Date.now() - idleRoomMs
    for (const [code, room] of rooms) {
      if (room.lastActiveAt < cutoff) {
        closeRoom(code, 'Room expired due to inactivity.')
      }
    }
  }, Math.min(60000, Math.max(50, Math.floor(idleRoomMs / 2))))

  function closeAll() {
    clearInterval(heartbeat)
    clearInterval(reaper)
    for (const code of [...rooms.keys()]) {
      closeRoom(code, 'Server shutting down.')
    }
    for (const ws of [...clients.keys()]) {
      try {
        ws.terminate()
      } catch {}
    }
    clients.clear()
  }

  function stats() {
    return {
      rooms: rooms.size,
      clients: clients.size,
    }
  }

  return { rooms, clients, closeAll, stats }
}
