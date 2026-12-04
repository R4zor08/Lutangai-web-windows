import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { fileURLToPath } from 'node:url'
import { getLanAddresses, injectServerConfig, mintTurnCredentials } from './index.mjs'

const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url))
const SERVER_ENTRY = path.join(SERVER_DIR, 'index.mjs')

let tempDist
let child
let baseUrl
let wsBase

function startCliServer(args, env = {}) {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, [SERVER_ENTRY, ...args], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, TURN_SECRET: '', TURN_URLS: '', TURN_URL: '', ...env },
    })
    let out = ''
    let err = ''
    const timer = setTimeout(() => {
      proc.kill()
      reject(new Error(`Server timed out starting.\nstdout:\n${out}\nstderr:\n${err}`))
    }, 10000)

    proc.stdout.on('data', (chunk) => {
      out += chunk.toString()
      const m = out.match(/Local:\s+https?:\/\/localhost:(\d+)/)
      if (m) {
        clearTimeout(timer)
        resolve({ proc, port: Number(m[1]), out })
      }
    })
    proc.stderr.on('data', (chunk) => {
      err += chunk.toString()
    })
    proc.once('exit', (code) => {
      clearTimeout(timer)
      reject(new Error(`Server exited early with code ${code}.\nstdout:\n${out}\nstderr:\n${err}`))
    })
  })
}

function stopCliServer(proc) {
  return new Promise((resolve) => {
    if (proc.exitCode !== null) return resolve()
    proc.removeAllListeners('exit')
    proc.once('exit', resolve)
    proc.kill()
    setTimeout(() => {
      if (proc.exitCode === null) proc.kill('SIGKILL')
      resolve()
    }, 1500).unref()
  })
}

before(async () => {
  tempDist = fs.mkdtempSync(path.join(os.tmpdir(), 'lutangai-srv-test-'))
  fs.mkdirSync(path.join(tempDist, 'assets'), { recursive: true })
  fs.writeFileSync(
    path.join(tempDist, 'index.html'),
    '<!doctype html><html><head><title>LUTANGAI</title></head><body><div id="root"></div></body></html>',
  )
  fs.writeFileSync(path.join(tempDist, 'assets', 'app-test.js'), 'console.log("ok")')

  const started = await startCliServer(['--port', '0', '--host', '127.0.0.1', '--dist', tempDist])
  child = started.proc
  baseUrl = `http://127.0.0.1:${started.port}`
  wsBase = `ws://127.0.0.1:${started.port}`
})

after(async () => {
  if (child && child.exitCode === null) {
    await new Promise((resolve) => {
      child.once('exit', resolve)
      child.kill()
      setTimeout(() => {
        if (child.exitCode === null) child.kill('SIGKILL')
        resolve()
      }, 1500)
    })
  }
  if (tempDist) fs.rmSync(tempDist, { recursive: true, force: true })
})

test('injectServerConfig injects LUTANGAI_SERVER and manifest before </head>', () => {
  const out = injectServerConfig('<html><head><title>Test</title></head><body></body></html>', {
    peerPath: '/peerjs',
    signalHost: '',
    signalSecure: undefined,
  })
  assert.match(out, /window\.LUTANGAI_SERVER=\{signal:location\.host,path:"\/peerjs",wsPath:"\/ws",iceEndpoint:"\/api\/ice",secure:location\.protocol==="https:"\};/)
  assert.match(out, /<link rel="manifest" href="\/manifest\.webmanifest">/)
  assert.match(out, /<link rel="apple-touch-icon" href="\/apple-touch-icon\.png">/)
})

test('injectServerConfig preserves $& replacement sequences and escapes < inside script JSON', () => {
  const out = injectServerConfig('<html><head><title>Test</title></head><body></body></html>', {
    peerPath: '/peerjs',
    signalHost: 'host$&.local</script>',
    signalSecure: true,
    // legacy option: static TURN credentials must never be written into the page
    turn: [{ urls: 'turn:turn.example:3478', username: 'u', credential: 'pa$&ss' }],
  })
  assert.match(out, /<\/head><body><\/body><\/html>$/)
  assert.equal(out.match(/<\/head>/g)?.length, 1)
  assert.ok(out.includes('host$&.local\\u003c/script>'))
  assert.ok(!out.includes('local</script>'))
  assert.ok(!out.includes('pa$&ss'), 'TURN credentials must never be injected into HTML')
  assert.ok(!out.includes('turn.example'))
})

test('PWA PNG icons are served with image/png content-type', async () => {
  for (const icon of ['/icon-192.png', '/icon-512.png', '/icon-maskable-512.png', '/apple-touch-icon.png']) {
    const res = await fetch(`${baseUrl}${icon}`)
    assert.equal(res.status, 200, `${icon} should return 200`)
    assert.match(res.headers.get('content-type') ?? '', /^image\/png/)
    const bytes = new Uint8Array(await res.arrayBuffer())
    assert.ok(bytes.length > 100, `${icon} should be non-empty PNG`)
    assert.deepEqual([...bytes.slice(0, 4)], [0x89, 0x50, 0x4e, 0x47])
  }
})

test('getLanAddresses returns array of IPv4 interface descriptors', () => {
  const list = getLanAddresses()
  assert.ok(Array.isArray(list))
  for (const item of list) {
    assert.equal(typeof item.name, 'string')
    assert.match(item.address, /^\d+\.\d+\.\d+\.\d+$/)
  }
})

test('GET /health reports ready server metadata', async () => {
  const res = await fetch(`${baseUrl}/health`)
  assert.equal(res.status, 200)
  const data = await res.json()
  assert.equal(data.ok, true)
  assert.equal(data.name, 'lutangai-server')
  assert.equal(data.peerjsPath, '/peerjs')
  assert.equal(data.built, true)
  assert.equal(data.wsPath, '/ws')
  assert.equal(typeof data.wsClients, 'number')
  assert.equal(typeof data.rooms, 'number')
  assert.ok(Array.isArray(data.lanAddresses))
  assert.equal(data.iceAvailable, false)
  assert.equal(data.https, false)
})

test('GET / injects window.LUTANGAI_SERVER and manifest into index.html', async () => {
  const res = await fetch(`${baseUrl}/`)
  assert.equal(res.status, 200)
  assert.match(res.headers.get('content-type') ?? '', /text\/html/)
  const html = await res.text()
  assert.match(html, /window\.LUTANGAI_SERVER=\{signal:location\.host,path:"\/peerjs",wsPath:"\/ws",iceEndpoint:"\/api\/ice",secure:location\.protocol==="https:"\};/)
  assert.match(html, /<link rel="manifest" href="\/manifest\.webmanifest">/)
})

test('GET /sw.js and /manifest.webmanifest serve with PWA-required MIME types', async () => {
  const sw = await fetch(`${baseUrl}/sw.js`)
  assert.equal(sw.status, 200)
  assert.match(sw.headers.get('content-type') ?? '', /javascript/)

  const manifest = await fetch(`${baseUrl}/manifest.webmanifest`)
  assert.equal(manifest.status, 200)
  assert.match(manifest.headers.get('content-type') ?? '', /manifest\+json/)
  const json = await manifest.json()
  assert.equal(json.short_name, 'LUTANGAI')
  assert.equal(json.orientation, 'landscape')
})

test('missing static assets return 404 instead of index.html', async () => {
  const missingAsset = await fetch(`${baseUrl}/assets/does-not-exist.js`)
  assert.equal(missingAsset.status, 404)
})

test('PeerJS /peerjs/peerjs/id and WebSocket signalling relay work between host and guest', async () => {
  const idRes = await fetch(`${baseUrl}/peerjs/peerjs/id?ts=1&version=1.5.4`)
  assert.equal(idRes.status, 200)
  const guestId = (await idRes.text()).trim()
  assert.ok(guestId.length > 0)

  const hostId = 'lutangai-lan-v1-K7QF2'
  const hostWs = new WebSocket(`${wsBase}/peerjs/peerjs?key=peerjs&id=${hostId}&token=tokA&version=1.5.4`)
  const guestWs = new WebSocket(`${wsBase}/peerjs/peerjs?key=peerjs&id=${guestId}&token=tokB&version=1.5.4`)

  const nextMsg = (ws) =>
    new Promise((resolve, reject) => {
      const onMsg = (ev) => {
        ws.removeEventListener('message', onMsg)
        resolve(JSON.parse(String(ev.data)))
      }
      ws.addEventListener('message', onMsg)
      ws.addEventListener('error', reject, { once: true })
    })

  const [hostOpen, guestOpen] = await Promise.all([nextMsg(hostWs), nextMsg(guestWs)])
  assert.equal(hostOpen.type, 'OPEN')
  assert.equal(guestOpen.type, 'OPEN')

  // Guest sends OFFER to host through signalling server
  const offerReady = nextMsg(hostWs)
  guestWs.send(JSON.stringify({ type: 'OFFER', dst: hostId, payload: { sdp: 'fake-offer', connectionId: 'dc_1', type: 'data' } }))
  const forwarded = await offerReady
  assert.equal(forwarded.type, 'OFFER')
  assert.equal(forwarded.src, guestId)
  assert.equal(forwarded.dst, hostId)
  assert.equal(forwarded.payload.connectionId, 'dc_1')

  // Duplicate ID with wrong token gets ID-TAKEN
  const dupWs = new WebSocket(`${wsBase}/peerjs/peerjs?key=peerjs&id=${hostId}&token=wrong&version=1.5.4`)
  const dupMsg = await nextMsg(dupWs)
  assert.equal(dupMsg.type, 'ID-TAKEN')

  hostWs.close()
  guestWs.close()
  dupWs.close()
})

// ---------------------------------------------------------------------------
// Phase 5: ephemeral TURN credentials (/api/ice)
// ---------------------------------------------------------------------------

test('mintTurnCredentials issues coturn use-auth-secret HMAC-SHA1 credentials', () => {
  assert.equal(mintTurnCredentials({ urls: [], secret: 's' }), null)
  assert.equal(mintTurnCredentials({ urls: ['turn:t.example:3478'], secret: '' }), null)

  const minted = mintTurnCredentials({ urls: ['turn:t.example:3478'], secret: 'topsecret', ttlSec: 600, nowSec: 1_000_000 })
  assert.equal(minted.ttl, 600)
  assert.equal(minted.expiresAt, 1_000_600)
  const { username, credential, urls } = minted.iceServer
  assert.equal(urls, 'turn:t.example:3478')
  assert.match(username, /^1000600:lutangai-[0-9a-f]{8}$/)
  assert.equal(credential, crypto.createHmac('sha1', 'topsecret').update(username).digest('base64'))
  assert.ok(!JSON.stringify(minted).includes('topsecret'))

  const multi = mintTurnCredentials({ urls: ['turn:a:3478', 'turns:a:5349'], secret: 'x', ttlSec: 5, nowSec: 0 })
  assert.deepEqual(multi.iceServer.urls, ['turn:a:3478', 'turns:a:5349'])
  assert.equal(multi.ttl, 60, 'ttl is clamped to at least 60 seconds')
  assert.equal(mintTurnCredentials({ urls: ['turn:a'], secret: 'x', ttlSec: 10 ** 9, nowSec: 0 }).ttl, 86400)
})

test('GET /api/ice reports no TURN when unconfigured', async () => {
  const res = await fetch(`${baseUrl}/api/ice`)
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('cache-control'), 'no-store')
  const data = await res.json()
  assert.equal(data.ok, true)
  assert.equal(data.iceAvailable, false)
  assert.deepEqual(data.iceServers, [])
})

test('GET /api/ice mints fresh ephemeral credentials and never leaks the TURN secret', async () => {
  const inst = await startCliServer(['--port', '0', '--host', '127.0.0.1', '--dist', tempDist], {
    TURN_SECRET: 'permanent-secret-do-not-leak',
    TURN_URLS: 'turn:turn.example:3478,turns:turn.example:5349',
    TURN_TTL_SEC: '900',
    STUN_URLS: 'stun:stun.example:3478',
  })
  const { port } = inst
  try {
    const url = `http://127.0.0.1:${port}`
    const a = await (await fetch(`${url}/api/ice`)).json()
    const b = await (await fetch(`${url}/api/ice`)).json()
    assert.equal(a.iceAvailable, true)
    assert.equal(a.ttl, 900)
    assert.ok(a.expiresAt > Math.floor(Date.now() / 1000))
    assert.deepEqual(a.iceServers[0], { urls: ['stun:stun.example:3478'] })
    const turn = a.iceServers[1]
    assert.deepEqual(turn.urls, ['turn:turn.example:3478', 'turns:turn.example:5349'])
    assert.equal(turn.credential, crypto.createHmac('sha1', 'permanent-secret-do-not-leak').update(turn.username).digest('base64'))
    assert.ok(Number(turn.username.split(':')[0]) >= a.expiresAt - 1)
    assert.notEqual(turn.username, b.iceServers[1].username, 'every request gets a unique username')
    assert.ok(!JSON.stringify(a).includes('permanent-secret-do-not-leak'))

    const html = await (await fetch(`${url}/`)).text()
    assert.ok(!html.includes('permanent-secret-do-not-leak'))
    assert.ok(!html.includes(turn.credential))
    assert.ok(!html.includes('turn.example'), 'TURN servers are only delivered through /api/ice')
    assert.match(html, /iceEndpoint:"\/api\/ice"/)
    const health = await (await fetch(`${url}/health`)).json()
    assert.equal(health.iceAvailable, true)
    assert.ok(!JSON.stringify(health).includes('permanent-secret-do-not-leak'))
  } finally {
    await stopCliServer(inst.proc)
  }
})

// ---------------------------------------------------------------------------
// Phase 5: /ws room relay
// ---------------------------------------------------------------------------

function wsClient(url) {
  const ws = new WebSocket(url)
  const queue = []
  const waiters = []
  const history = []
  let closed = false
  let closeCode = null
  const pump = () => {
    for (let i = waiters.length - 1; i >= 0; i--) {
      const w = waiters[i]
      const idx = queue.findIndex(w.pred)
      if (idx >= 0) {
        const [msg] = queue.splice(idx, 1)
        waiters.splice(i, 1)
        clearTimeout(w.timer)
        w.resolve(msg)
      }
    }
  }
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data))
    history.push(msg)
    queue.push(msg)
    pump()
  })
  ws.addEventListener('close', (ev) => {
    closed = true
    closeCode = ev.code
    for (const w of waiters.splice(0)) {
      clearTimeout(w.timer)
      w.reject(new Error('socket closed while waiting'))
    }
  })
  const opened = new Promise((resolve, reject) => {
    ws.addEventListener('open', () => resolve(), { once: true })
    ws.addEventListener('error', () => reject(new Error('ws connect failed')), { once: true })
  })
  return {
    ws,
    history,
    opened,
    get closed() {
      return closed
    },
    get closeCode() {
      return closeCode
    },
    send: (obj) => ws.send(typeof obj === 'string' ? obj : JSON.stringify(obj)),
    next: (type, timeoutMs = 3000) =>
      new Promise((resolve, reject) => {
        const pred = typeof type === 'function' ? type : (m) => m.type === type
        const timer = setTimeout(() => reject(new Error(`timeout waiting for ${typeof type === 'string' ? type : 'message'}`)), timeoutMs)
        waiters.push({ pred, resolve, reject, timer })
        pump()
      }),
    waitClosed: (timeoutMs = 3000) =>
      new Promise((resolve, reject) => {
        if (closed) return resolve(closeCode)
        const timer = setTimeout(() => reject(new Error('timeout waiting for close')), timeoutMs)
        ws.addEventListener('close', (ev) => {
          clearTimeout(timer)
          resolve(ev.code)
        })
      }),
    close: () => {
      try {
        ws.close()
      } catch {}
    },
  }
}

async function connect(url) {
  const c = wsClient(`${url}/ws`)
  await c.opened
  return c
}

async function makeRoom(url) {
  const host = await connect(url)
  host.send({ type: 'create' })
  const created = await host.next('room-created')
  return { host, code: created.code, hostId: created.selfId }
}

async function joinRoom(url, code, token = '') {
  const guest = await connect(url)
  guest.send({ type: 'join', code, token })
  return guest
}

test('/ws: host creates a room and a guest joins it', async () => {
  const { host, code, hostId } = await makeRoom(baseUrl)
  assert.match(code, /^[A-Z0-9]{5}$/)

  const guest = await joinRoom(baseUrl, code)
  const joined = await guest.next('joined')
  assert.equal(joined.code, code)
  assert.equal(joined.hostId, hostId)
  assert.equal(joined.reconnected, false)
  const open = await host.next('peer-open')
  assert.equal(open.id, joined.selfId)

  const health = await (await fetch(`${baseUrl}/health`)).json()
  assert.ok(health.rooms >= 1)
  assert.ok(health.wsClients >= 2)

  host.close()
  guest.close()
})

test('/ws: joining an unknown room reports not-found; lowercase codes are normalised', async () => {
  const guest = await joinRoom(baseUrl, 'ZZZZZ')
  const err = await guest.next('ws-error')
  assert.equal(err.reason, 'not-found')
  guest.close()

  const { host, code } = await makeRoom(baseUrl)
  const g2 = await joinRoom(baseUrl, ` ${code.toLowerCase()} `)
  assert.equal((await g2.next('joined')).code, code)
  host.close()
  g2.close()
})

test('/ws: host relays to everyone or one guest, guests only reach the host with a stamped sender', async () => {
  const { host, code, hostId } = await makeRoom(baseUrl)
  const g1 = await joinRoom(baseUrl, code)
  const g2 = await joinRoom(baseUrl, code)
  const id1 = (await g1.next('joined')).selfId
  const id2 = (await g2.next('joined')).selfId
  await host.next((m) => m.type === 'peer-open' && m.id === id2)

  host.send({ type: 'relay', data: { type: 'roster', members: [] } })
  const r1 = await g1.next('relay')
  const r2 = await g2.next('relay')
  assert.equal(r1.from, hostId)
  assert.equal(r1.data.type, 'roster')
  assert.equal(r2.from, hostId)

  host.send({ type: 'relay', to: id1, data: { type: 'welcome', id: id1, race: null } })
  assert.equal((await g1.next('relay')).data.type, 'welcome')

  // guest -> host: the server stamps `from`, a spoofed value inside the envelope is ignored
  g1.send({ type: 'relay', from: 'someone-else', to: id2, data: { type: 'ping', t0: 5 } })
  const atHost = await host.next('relay')
  assert.equal(atHost.from, id1)
  assert.equal(atHost.data.type, 'ping')
  // guests can never message each other directly
  await assert.rejects(g2.next('relay', 300))
  // the unaddressed host->all relay did not reach g2 twice; welcome stayed private to g1
  assert.equal(g2.history.filter((m) => m.type === 'relay').length, 1)

  host.close()
  g1.close()
  g2.close()
})

test('/ws: a room holds the host plus seven guests, the eighth guest gets full', async () => {
  const { host, code } = await makeRoom(baseUrl)
  const guests = []
  for (let i = 0; i < 7; i++) {
    const g = await joinRoom(baseUrl, code)
    await g.next('joined')
    guests.push(g)
  }
  const extra = await joinRoom(baseUrl, code)
  const err = await extra.next('ws-error')
  assert.equal(err.reason, 'full')

  // a guest leaving frees a seat
  guests[0].close()
  await host.next((m) => m.type === 'peer-close' && m.transient === false)
  const again = await joinRoom(baseUrl, code)
  await again.next('joined')

  for (const c of [host, extra, again, ...guests]) c.close()
})

test('/ws: a running race locks the room, and a dropped racer can rejoin with its token', async () => {
  const { host, code } = await makeRoom(baseUrl)
  const g1 = await joinRoom(baseUrl, code, 'token-g1-abcdef')
  const joined = await g1.next('joined')
  await host.next('peer-open')

  host.send({ type: 'relay', data: { type: 'start', race: {} } })
  await g1.next('relay')

  const late = await joinRoom(baseUrl, code, 'token-late-zzz')
  assert.equal((await late.next('ws-error')).reason, 'busy')

  // connection drops mid-race: host is told it is transient, the seat is held
  g1.close()
  const closing = await host.next('peer-close')
  assert.equal(closing.id, joined.selfId)
  assert.equal(closing.transient, true)

  const back = await joinRoom(baseUrl, code, 'token-g1-abcdef')
  const rejoined = await back.next('joined')
  assert.equal(rejoined.reconnected, true)
  assert.equal(rejoined.selfId, joined.selfId)
  const reopen = await host.next('peer-open')
  assert.equal(reopen.reconnected, true)

  // the race ends: the room unlocks
  host.send({ type: 'room-state', racing: false })
  await new Promise((r) => setTimeout(r, 50))
  const fresh = await joinRoom(baseUrl, code, 'token-fresh-1')
  await fresh.next('joined')

  for (const c of [host, late, back, fresh]) c.close()
})

test('/ws: guests are told immediately when the host disconnects', async () => {
  const { host, code } = await makeRoom(baseUrl)
  const g1 = await joinRoom(baseUrl, code)
  const g2 = await joinRoom(baseUrl, code)
  await g1.next('joined')
  await g2.next('joined')

  host.close()
  assert.equal((await g1.next('host-closed')).type, 'host-closed')
  assert.equal((await g2.next('host-closed')).type, 'host-closed')
  // the room is gone for newcomers
  const late = await joinRoom(baseUrl, code)
  assert.equal((await late.next('ws-error')).reason, 'not-found')
  late.close()
})

test('/ws: explicit host-close ends the room with a reason', async () => {
  const { host, code } = await makeRoom(baseUrl)
  const g1 = await joinRoom(baseUrl, code)
  await g1.next('joined')
  host.send({ type: 'host-close', reason: 'Host quit the lobby' })
  const closed = await g1.next('host-closed')
  assert.equal(closed.reason, 'Host quit the lobby')
  host.close()
})

test('/ws: malformed JSON is reported, oversized frames close the socket, ping gets pong', async () => {
  const c = await connect(baseUrl)
  c.send('this is { not json')
  assert.equal((await c.next('ws-error')).reason, 'bad-json')
  c.send({ type: 'ws-ping', t0: 1234 })
  const pong = await c.next('ws-pong')
  assert.equal(pong.t0, 1234)
  // unknown / nonsense messages are ignored without killing the socket
  c.send({ type: 'does-not-exist' })
  c.send({ nope: true })
  c.send({ type: 'ws-ping', t0: 1 })
  await c.next('ws-pong')

  c.send(JSON.stringify({ type: 'relay', data: { type: 'x', pad: 'a'.repeat(70_000) } }))
  const code = await c.waitClosed()
  assert.equal(code, 1009)
})

test('/ws: idle rooms are reaped', async () => {
  const inst = await startCliServer(['--port', '0', '--host', '127.0.0.1', '--dist', tempDist, '--room-idle-ms', '200'])
  const url = `ws://127.0.0.1:${inst.port}`
  try {
    const { host, code } = await makeRoom(url)
    const guest = await joinRoom(url, code)
    await guest.next('joined')
    const closed = await guest.next('host-closed', 4000)
    assert.match(closed.reason, /inactiv/i)
    const health = await (await fetch(`http://127.0.0.1:${inst.port}/health`)).json()
    assert.equal(health.rooms, 0)
    host.close()
    guest.close()
  } finally {
    await stopCliServer(inst.proc)
  }
})

test('/ws and /peerjs upgrades coexist on one port', async () => {
  const { host, code } = await makeRoom(baseUrl)
  const peerWs = new WebSocket(`${wsBase}/peerjs/peerjs?key=peerjs&id=coexist-${Date.now()}&token=t1&version=1.5.4`)
  const open = await new Promise((resolve, reject) => {
    peerWs.addEventListener('message', (ev) => resolve(JSON.parse(String(ev.data))), { once: true })
    peerWs.addEventListener('error', reject, { once: true })
  })
  assert.equal(open.type, 'OPEN')
  const guest = await joinRoom(baseUrl, code)
  await guest.next('joined')
  peerWs.close()
  host.close()
  guest.close()

  // unknown upgrade paths are refused
  const bad = new WebSocket(`${wsBase}/nope`)
  await new Promise((resolve) => {
    bad.addEventListener('error', resolve, { once: true })
    bad.addEventListener('close', resolve, { once: true })
  })
})