import { afterEach, describe, expect, it, vi } from 'vitest'

import type { RoomTransport, TransportCallbacks } from '../src/shared/net/transport'
import type { SnapshotMsg } from '../src/shared/net/protocol'

// The mock transports below replace PeerJS entirely; this keeps the node test environment free of WebRTC.
vi.mock('peerjs', () => ({ default: class FakePeer {} }))

type RoomMod = typeof import('../src/shared/net/room')

type Ends = { cb: TransportCallbacks; tr: MockTransport }

/** In-memory stand-in for the /ws relay: one host, many guests, optional one-way latency. */
class Hub {
  host: (Ends & { id: string }) | null = null
  guests = new Map<string, Ends>()
  count = 0
  constructor(public delay = 0) {}

  later(fn: () => void) {
    if (this.delay > 0) setTimeout(fn, this.delay)
    else queueMicrotask(fn)
  }

  /** Simulates a dropped connection (not a clean leave). */
  drop(guestId: string, transient = true) {
    const g = this.guests.get(guestId)
    if (!g) return
    this.guests.delete(guestId)
    this.host?.cb.onPeerClose(guestId, transient)
    g.cb.onPeerClose(this.host?.id ?? '', transient)
  }
}

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T

class MockTransport implements RoomTransport {
  readonly kind = 'ws-relay' as const
  private id = ''
  private role: 'host' | 'guest' | null = null

  constructor(private readonly hub: Hub) {}

  create(code: string, cb: TransportCallbacks) {
    this.role = 'host'
    this.id = `host-${code}`
    this.hub.host = { cb, tr: this, id: this.id }
    queueMicrotask(() => cb.onReady({ selfId: this.id, code }))
  }

  join(code: string, _token: string, cb: TransportCallbacks) {
    this.role = 'guest'
    const hub = this.hub
    this.id = `g${++hub.count}`
    hub.guests.set(this.id, { cb, tr: this })
    hub.later(() => {
      const host = hub.host
      if (!host) {
        cb.onError({ type: 'peer-unavailable' })
        return
      }
      cb.onReady({ selfId: this.id, code })
      host.cb.onPeerOpen(this.id, false)
      cb.onPeerOpen(host.id, false)
    })
  }

  sendToHost(data: unknown) {
    const hub = this.hub
    const from = this.id
    const payload = clone(data)
    hub.later(() => hub.host?.cb.onData(from, payload))
    return true
  }

  sendToPeer(peerId: string, data: unknown) {
    const hub = this.hub
    const payload = clone(data)
    const g = hub.guests.get(peerId)
    if (!g) return false
    hub.later(() => g.cb.onData(hub.host?.id ?? '', payload))
    return true
  }

  broadcast(data: unknown) {
    for (const id of [...this.hub.guests.keys()]) this.sendToPeer(id, data)
  }

  closePeer(peerId: string) {
    this.hub.guests.delete(peerId)
  }

  notifyHostClosed(reason?: string) {
    const hub = this.hub
    for (const g of hub.guests.values()) hub.later(() => g.cb.onHostClosed(reason ?? 'The host closed the room.'))
  }

  destroy() {
    if (this.role === 'guest') {
      const had = this.hub.guests.delete(this.id)
      if (had) this.hub.host?.cb.onPeerClose(this.id, false)
    } else if (this.role === 'host' && this.hub.host?.tr === this) {
      this.hub.host = null
    }
  }
}

const opened: RoomMod[] = []

async function loadRoom(hub: Hub): Promise<RoomMod> {
  vi.resetModules()
  const room = (await import('../src/shared/net/room')) as RoomMod
  room.setTransportFactory(() => new MockTransport(hub))
  opened.push(room)
  return room
}

const tick = (ms = 15) => new Promise<void>((r) => setTimeout(r, ms))

async function openLobby(hub: Hub, guestCount: number) {
  const host = await loadRoom(hub)
  host.createRoom('Hosty', 'ember', 'lan')
  await vi.waitFor(() => expect(host.getRoom().status).toBe('lobby'))
  const guests: RoomMod[] = []
  for (let i = 0; i < guestCount; i++) {
    const g = await loadRoom(hub)
    g.joinRoom(host.getRoom().code, `Guest${i}`, 'volt', 'lan')
    guests.push(g)
    await vi.waitFor(() => expect(host.getRoom().members).toHaveLength(i + 2))
  }
  return { host, guests }
}

afterEach(() => {
  for (const r of opened.splice(0)) r.leaveRoom()
})

describe('room lifecycle over a mock transport', () => {
  it('refuses LAN rooms with no host IP address instead of using the internet', async () => {
    vi.resetModules()
    const room = (await import('../src/shared/net/room')) as RoomMod
    room.setTransportFactory(null)
    opened.push(room)
    // make sure no IP is saved from an earlier test
    const { saveServers } = await import('../src/shared/net/servers')
    saveServers({ signal: '' })
    room.createRoom('Hosty', 'ember', 'lan')
    await vi.waitFor(() => expect(room.getRoom().status).toBe('error'), { timeout: 3000 })
    expect(room.getRoom().error).toMatch(/host IP address/i)
    expect(room.getRoom().error).toMatch(/192\.168\.43\.1:9000/)
    expect(room.getRoom().transport).toBeNull()
  })

  it('connects a host and guest into one lobby', async () => {
    const hub = new Hub()
    const { host, guests } = await openLobby(hub, 1)
    const guest = guests[0]
    await vi.waitFor(() => expect(guest.getRoom().status).toBe('lobby'))
    expect(guest.getRoom().transport).toBe('ws-relay')
    expect(guest.getRoom().members.map((m) => m.name).sort()).toEqual(['Guest0', 'Hosty'])
    expect(host.getRoom().members.find((m) => m.host)?.name).toBe('Hosty')
    expect(guest.getRoom().isHost).toBe(false)
  })

  it('holds eight runners and turns the ninth away with a clear error', async () => {
    const hub = new Hub()
    const { host, guests } = await openLobby(hub, 7)
    expect(host.getRoom().members).toHaveLength(8)
    expect(host.getRoom().settings.bots).toBe(0)

    const ninth = await loadRoom(hub)
    ninth.joinRoom(host.getRoom().code, 'Late', 'moss', 'lan')
    await vi.waitFor(() => expect(ninth.getRoom().status).toBe('error'))
    expect(ninth.getRoom().error).toMatch(/full/i)
    expect(host.getRoom().members).toHaveLength(8)
    // bots can never push the field over eight
    host.updateSettings({ bots: 7 })
    expect(host.getRoom().settings.bots).toBe(0)
    expect(guests).toHaveLength(7)
  })

  it('tells guests the moment the host leaves', async () => {
    const hub = new Hub()
    const { host, guests } = await openLobby(hub, 2)
    host.leaveRoom()
    for (const g of guests) {
      await vi.waitFor(() => expect(g.getRoom().status).toBe('error'))
      expect(g.getRoom().closedReason).toMatch(/host closed the room/i)
    }
  })

  it('starts a race, validates guest inputs and delivers snapshots', async () => {
    const hub = new Hub()
    const { host, guests } = await openLobby(hub, 2)
    for (const g of guests) g.setReady(true)
    await vi.waitFor(() => expect(host.allReady()).toBe(true))
    host.updateSettings({ bots: 3 })
    host.startRace()
    expect(host.getRoom().racing).toBe(true)
    const race = host.getRoom().race!
    expect(race.humans).toHaveLength(3)
    expect(race.bots).toHaveLength(3)
    for (const g of guests) await vi.waitFor(() => expect(g.getRoom().race?.seed).toBe(race.seed))

    const g0 = guests[0]
    g0.sendInput(race.seed, 1, 4, 'switch')
    g0.sendInput(race.seed, 2, 5, 'sprint')
    await tick()
    expect(host.takeGuestInputs().map((i) => i.seq)).toEqual([1, 2])
    g0.sendInput(race.seed, 3, 6, 'switch')
    g0.sendInput(race.seed, 3, 6, 'switch') // duplicate sequence -> rejected by InputGuard
    g0.sendInput(race.seed + 1, 4, 6, 'switch') // wrong match seed -> ignored
    await tick()
    const inputs = host.takeGuestInputs()
    expect(inputs.map((i) => i.seq)).toEqual([3])
    expect(inputs[0].id).toBe(g0.getRoom().selfId)
    expect(host.getRoom().rejected).toBe(1)

    const snapMsg: SnapshotMsg = {
      type: 'snapshot',
      seed: race.seed,
      tick: 12,
      ack: { [g0.getRoom().selfId]: 3 },
      chaseX: 0,
      nextKnock: 20,
      over: false,
      racers: [
        {
          id: host.getRoom().selfId,
          x: 120,
          y: 278,
          vy: 0,
          g: 1,
          grounded: true,
          airSwitch: true,
          blocked: false,
          blockedTime: 0,
          zoneX: 0,
          dead: false,
          cause: '',
          respawnTimer: 0,
          protect: 0,
          finished: false,
          finishTime: null,
          eliminated: false,
          eliminatedAt: null,
          bestX: 120,
          lastCheckpoint: 0,
          lastDeathCp: -1,
          cpDeaths: 0,
          switches: 0,
          deaths: 0,
          perfects: 0,
          boost: 0,
          meter: 0.5,
          sprint: 0,
          overdrive: false,
          stumble: 0,
          padX: 0,
          orbX: 0,
          skill: null,
          knock: 0,
          emote: -1,
          emoteN: 0,
        },
      ],
    }
    host.sendSnapshot(snapMsg)
    for (const g of guests) {
      await vi.waitFor(() => {
        const got = g.takeSnapshots()
        expect(got.length).toBeGreaterThan(0)
        expect(got[got.length - 1].msg.tick).toBe(12)
      })
    }
  })

  it('locks the room during a race', async () => {
    const hub = new Hub()
    const { host, guests } = await openLobby(hub, 1)
    guests[0].setReady(true)
    await vi.waitFor(() => expect(host.allReady()).toBe(true))
    host.startRace()
    const late = await loadRoom(hub)
    late.joinRoom(host.getRoom().code, 'Late', 'moss', 'lan')
    await vi.waitFor(() => expect(late.getRoom().status).toBe('error'))
    expect(late.getRoom().error).toMatch(/race is running/i)
  })

  it('keeps a dropped racer\'s seat and restores it when the guest reconnects', async () => {
    const hub = new Hub()
    const { host, guests } = await openLobby(hub, 1)
    const guest = guests[0]
    guest.setReady(true)
    await vi.waitFor(() => expect(host.allReady()).toBe(true))
    host.startRace()
    await vi.waitFor(() => expect(guest.getRoom().racing).toBe(true))
    const id = guest.getRoom().selfId
    expect(id).toBeTruthy()

    hub.drop(id)
    await vi.waitFor(() => expect(host.getRoom().away).toContain(id))
    expect(host.getRoom().members.some((m) => m.id === id)).toBe(true)
    expect(guest.getRoom().reconnecting).toBe(true)

    await vi.waitFor(() => expect(guest.getRoom().reconnecting).toBe(false), { timeout: 4000 })
    expect(guest.getRoom().selfId).toBe(id)
    await vi.waitFor(() => expect(host.getRoom().away).not.toContain(id))
    expect(host.getRoom().members.filter((m) => m.id === id)).toHaveLength(1)
  })

  it('removes a guest who drops in the lobby', async () => {
    const hub = new Hub()
    const { host, guests } = await openLobby(hub, 2)
    const id = guests[0].getRoom().selfId
    hub.drop(id, false)
    await vi.waitFor(() => expect(host.getRoom().members).toHaveLength(2))
    expect(host.getRoom().members.some((m) => m.id === id)).toBe(false)
  })
})

describe('connection telemetry', () => {
  it('measures a healthy link as good and shares the guest ping with the host roster', async () => {
    const hub = new Hub()
    const { host, guests } = await openLobby(hub, 1)
    const guest = guests[0]
    await vi.waitFor(() => expect(guest.getRoom().quality).toBe('good'), { timeout: 3000 })
    expect(guest.getRoom().ping).toBeLessThan(60)
    await vi.waitFor(
      () => {
        const m = host.getRoom().members.find((x) => !x.host)
        expect(m?.ping).not.toBeNull()
        expect(m?.quality).toBe('good')
      },
      { timeout: 3000 },
    )
  })

  it('flags a high-latency link as poor', async () => {
    const hub = new Hub(95)
    const { host, guests } = await openLobby(hub, 1)
    const guest = guests[0]
    await vi.waitFor(() => expect(guest.getRoom().quality).toBe('poor'), { timeout: 4000 })
    expect(guest.getRoom().ping).toBeGreaterThan(140)
    await vi.waitFor(
      () => {
        const m = host.getRoom().members.find((x) => !x.host)
        expect(m?.quality).toBe('poor')
      },
      { timeout: 4000 },
    )
  })
})
