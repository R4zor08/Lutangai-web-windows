import Peer, { type DataConnection, type PeerOptions } from 'peerjs'

export type TransportKind = 'ws-relay' | 'peerjs'

export interface TransportCallbacks {
  onReady: (info: { selfId: string; code: string; reconnected?: boolean }) => void
  onPeerOpen: (peerId: string, reconnected?: boolean) => void
  onPeerClose: (peerId: string, transient?: boolean) => void
  onData: (peerId: string, data: unknown) => void
  onHostClosed: (reason: string) => void
  onError: (err: { type: string; message?: string }) => void
}

export interface RoomTransport {
  readonly kind: TransportKind
  create(code: string, cb: TransportCallbacks): void
  join(code: string, token: string, cb: TransportCallbacks): void
  sendToHost(data: unknown): boolean
  sendToPeer(peerId: string, data: unknown): boolean
  broadcast(data: unknown): void
  closePeer(peerId: string): void
  notifyHostClosed(reason?: string): void
  destroy(): void
}

/**
 * WebRTC DataChannel transport backed by PeerJS signalling (public broker or
 * custom server /peerjs). Used for Internet P2P rooms and PeerJS-only LAN fallback.
 */
export class PeerTransport implements RoomTransport {
  readonly kind: TransportKind = 'peerjs'
  private peer: Peer | null = null
  private hostConn: DataConnection | null = null
  private conns = new Map<string, DataConnection>()
  private destroyed = false

  constructor(
    private readonly peerIdPrefix: string,
    private readonly options: PeerOptions,
  ) {}

  create(code: string, cb: TransportCallbacks): void {
    this.destroyed = false
    const p = new Peer(this.peerIdPrefix + code, this.options)
    this.peer = p

    p.on('open', (id) => {
      if (this.destroyed || this.peer !== p) return
      cb.onReady({ selfId: id, code })
    })

    p.on('error', (err: { type?: string; message?: string }) => {
      if (this.destroyed || this.peer !== p) return
      cb.onError({ type: err.type ?? 'network', message: err.message })
    })

    p.on('connection', (conn) => {
      if (this.destroyed || this.peer !== p) {
        conn.close()
        return
      }
      this.conns.set(conn.peer, conn)
      conn.on('open', () => {
        if (!this.destroyed && this.conns.get(conn.peer) === conn) cb.onPeerOpen(conn.peer, false)
      })
      conn.on('data', (raw) => {
        if (!this.destroyed) cb.onData(conn.peer, raw)
      })
      conn.on('close', () => {
        if (this.destroyed) return
        if (this.conns.get(conn.peer) === conn) this.conns.delete(conn.peer)
        cb.onPeerClose(conn.peer, false)
      })
      conn.on('error', () => {
        if (this.destroyed) return
        if (this.conns.get(conn.peer) === conn) this.conns.delete(conn.peer)
        cb.onPeerClose(conn.peer, false)
      })
    })
  }

  join(code: string, _token: string, cb: TransportCallbacks): void {
    this.destroyed = false
    const p = new Peer(this.options)
    this.peer = p
    const targetId = this.peerIdPrefix + code

    p.on('open', (selfId) => {
      if (this.destroyed || this.peer !== p) return
      const conn = p.connect(targetId, { reliable: true })
      this.hostConn = conn
      conn.on('open', () => {
        if (this.destroyed || this.hostConn !== conn) return
        cb.onReady({ selfId, code, reconnected: false })
        cb.onPeerOpen(targetId, false)
      })
      conn.on('data', (raw) => {
        if (!this.destroyed && this.hostConn === conn) cb.onData(targetId, raw)
      })
      conn.on('close', () => {
        if (this.destroyed || this.hostConn !== conn) return
        this.hostConn = null
        cb.onPeerClose(targetId, false)
      })
      conn.on('error', () => {
        if (this.destroyed || this.hostConn !== conn) return
        this.hostConn = null
        cb.onPeerClose(targetId, false)
      })
    })

    p.on('error', (err: { type?: string; message?: string }) => {
      if (this.destroyed || this.peer !== p) return
      cb.onError({ type: err.type ?? 'network', message: err.message })
    })
  }

  sendToHost(data: unknown): boolean {
    if (!this.hostConn?.open) return false
    try {
      this.hostConn.send(data)
      return true
    } catch {
      return false
    }
  }

  sendToPeer(peerId: string, data: unknown): boolean {
    const conn = this.conns.get(peerId)
    if (!conn?.open) return false
    try {
      conn.send(data)
      return true
    } catch {
      return false
    }
  }

  broadcast(data: unknown): void {
    for (const conn of this.conns.values()) {
      if (conn.open) {
        try {
          conn.send(data)
        } catch {}
      }
    }
  }

  closePeer(peerId: string): void {
    const conn = this.conns.get(peerId)
    if (conn) {
      this.conns.delete(peerId)
      try {
        conn.close()
      } catch {}
    }
  }

  notifyHostClosed(reason = 'The host closed the room.'): void {
    this.broadcast({ type: 'host-closed', reason })
  }

  destroy(): void {
    this.destroyed = true
    for (const conn of this.conns.values()) {
      try {
        conn.close()
      } catch {}
    }
    this.conns.clear()
    try {
      this.hostConn?.close()
    } catch {}
    this.hostConn = null
    try {
      this.peer?.destroy()
    } catch {}
    this.peer = null
  }
}

/**
 * WebSocket room relay transport (/ws on the LUTANGAI server).
 * Works cleanly on offline Wi-Fi/hotspots without STUN, TURN, mDNS, or WebRTC ICE.
 */
export class WsRelayTransport implements RoomTransport {
  readonly kind: TransportKind = 'ws-relay'
  private ws: WebSocket | null = null
  private hostId = ''
  private isHost = false
  private opened = false
  private destroyed = false

  constructor(private readonly wsUrl: string) {}

  private sendRaw(payload: unknown): boolean {
    if (!this.ws || this.ws.readyState !== 1) return false
    try {
      this.ws.send(JSON.stringify(payload))
      return true
    } catch {
      return false
    }
  }

  create(code: string, cb: TransportCallbacks): void {
    this.destroyed = false
    this.isHost = true
    this.opened = false
    const ws = new WebSocket(this.wsUrl)
    this.ws = ws

    ws.addEventListener('open', () => {
      if (this.destroyed || this.ws !== ws) return
      this.sendRaw({ type: 'create', code })
    })

    ws.addEventListener('message', (ev) => {
      if (this.destroyed || this.ws !== ws) return
      let msg: Record<string, unknown>
      try {
        msg = JSON.parse(String(ev.data)) as Record<string, unknown>
      } catch {
        return
      }
      if (!msg || typeof msg.type !== 'string') return
      if (msg.type === 'room-created' && typeof msg.selfId === 'string' && typeof msg.code === 'string') {
        this.opened = true
        cb.onReady({ selfId: msg.selfId, code: msg.code })
      } else if (msg.type === 'peer-open' && typeof msg.id === 'string') {
        cb.onPeerOpen(msg.id, Boolean(msg.reconnected))
      } else if (msg.type === 'peer-close' && typeof msg.id === 'string') {
        cb.onPeerClose(msg.id, Boolean(msg.transient))
      } else if (msg.type === 'relay' && typeof msg.from === 'string') {
        cb.onData(msg.from, msg.data)
      } else if (msg.type === 'ws-error') {
        cb.onError({
          type: typeof msg.reason === 'string' ? msg.reason : 'ws-error',
          message: typeof msg.message === 'string' ? msg.message : undefined,
        })
      }
    })

    ws.addEventListener('close', () => {
      if (this.destroyed || this.ws !== ws) return
      this.ws = null
      cb.onError({ type: 'network', message: 'Lost connection to the LUTANGAI server.' })
    })

    ws.addEventListener('error', () => {
      if (this.destroyed || this.ws !== ws) return
      if (!this.opened) cb.onError({ type: 'server-error', message: 'Could not reach the LUTANGAI WebSocket relay.' })
    })
  }

  join(code: string, token: string, cb: TransportCallbacks): void {
    this.destroyed = false
    this.isHost = false
    this.opened = false
    const ws = new WebSocket(this.wsUrl)
    this.ws = ws

    ws.addEventListener('open', () => {
      if (this.destroyed || this.ws !== ws) return
      this.sendRaw({ type: 'join', code, token })
    })

    ws.addEventListener('message', (ev) => {
      if (this.destroyed || this.ws !== ws) return
      let msg: Record<string, unknown>
      try {
        msg = JSON.parse(String(ev.data)) as Record<string, unknown>
      } catch {
        return
      }
      if (!msg || typeof msg.type !== 'string') return
      if (msg.type === 'joined' && typeof msg.selfId === 'string' && typeof msg.hostId === 'string' && typeof msg.code === 'string') {
        this.opened = true
        this.hostId = msg.hostId
        cb.onReady({ selfId: msg.selfId, code: msg.code, reconnected: Boolean(msg.reconnected) })
        cb.onPeerOpen(msg.hostId, Boolean(msg.reconnected))
      } else if (msg.type === 'relay' && typeof msg.from === 'string') {
        cb.onData(msg.from, msg.data)
      } else if (msg.type === 'host-closed') {
        this.destroyed = true
        try {
          ws.close(1000)
        } catch {}
        this.ws = null
        cb.onHostClosed(typeof msg.reason === 'string' ? msg.reason : 'The host closed the room.')
      } else if (msg.type === 'ws-error') {
        const reason = typeof msg.reason === 'string' ? msg.reason : 'ws-error'
        const mapped = reason === 'not-found' ? 'peer-unavailable' : reason
        cb.onError({
          type: mapped,
          message: typeof msg.message === 'string' ? msg.message : undefined,
        })
      }
    })

    ws.addEventListener('close', () => {
      if (this.destroyed || this.ws !== ws) return
      this.ws = null
      if (this.opened && this.hostId) {
        cb.onPeerClose(this.hostId, true)
      } else {
        cb.onError({ type: 'network', message: 'Could not reach the LUTANGAI server.' })
      }
    })

    ws.addEventListener('error', () => {
      if (this.destroyed || this.ws !== ws) return
      if (!this.opened) cb.onError({ type: 'network', message: 'Could not reach the LUTANGAI server.' })
    })
  }

  sendToHost(data: unknown): boolean {
    if (this.isHost) return false
    return this.sendRaw({ type: 'relay', data })
  }

  sendToPeer(peerId: string, data: unknown): boolean {
    if (!this.isHost) return false
    return this.sendRaw({ type: 'relay', to: peerId, data })
  }

  broadcast(data: unknown): void {
    if (!this.isHost) return
    this.sendRaw({ type: 'relay', data })
  }

  closePeer(_peerId: string): void {
    // Server cleans up socket after full/busy relay or disconnect
  }

  notifyHostClosed(reason = 'The host closed the room.'): void {
    if (!this.isHost) return
    this.sendRaw({ type: 'host-close', reason })
  }

  destroy(): void {
    this.destroyed = true
    try {
      this.ws?.close(1000)
    } catch {}
    this.ws = null
  }
}
