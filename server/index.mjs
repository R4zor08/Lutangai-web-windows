import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { ExpressPeerServer } from 'peer'
import { WebSocketServer } from 'ws'
import { createRoomRelay } from './rooms.mjs'

const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(SERVER_DIR, '..')
const DEFAULT_PUBLIC_DIR = path.join(SERVER_DIR, 'public')
const DEFAULT_DIST_DIR = path.join(ROOT_DIR, 'dist')

function normalizeMountPath(raw, fallback) {
  const cleaned = '/' + String(raw ?? fallback).trim().replace(/^\/+/, '').replace(/\/+$/, '')
  return cleaned === '/' ? fallback : cleaned
}

function parseBool(v, fallback = false) {
  if (v === undefined || v === null || v === '') return fallback
  if (typeof v === 'boolean') return v
  return ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase())
}

function parseUrlList(raw) {
  if (!raw) return []
  return String(raw)
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/** Lists non-loopback IPv4 addresses on this machine, private LAN ranges first. */
export function getLanAddresses() {
  const ifaces = os.networkInterfaces()
  const addrs = []
  for (const [name, list] of Object.entries(ifaces)) {
    if (!list) continue
    for (const info of list) {
      if (info.family !== 'IPv4' || info.internal) continue
      if (info.address.startsWith('169.254.')) continue
      const isPrivate =
        info.address.startsWith('192.168.') ||
        info.address.startsWith('10.') ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(info.address)
      addrs.push({ name, address: info.address, isPrivate })
    }
  }
  addrs.sort((a, b) => Number(b.isPrivate) - Number(a.isPrivate))
  return addrs
}

function safeJson(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c')
}

function buildInjectedHead(opts) {
  const signalExpr = opts.signalHost ? safeJson(opts.signalHost) : 'location.host'
  const secureExpr = opts.signalSecure !== undefined ? String(Boolean(opts.signalSecure)) : 'location.protocol==="https:"'
  const peerPath = opts.peerPath ?? '/peerjs'
  const wsPath = opts.wsPath ?? '/ws'
  const iceEndpoint = opts.iceEndpoint ?? '/api/ice'

  // Never inject TURN secrets or static credentials into HTML; clients fetch ephemeral credentials via iceEndpoint.
  const fields = [
    `signal:${signalExpr}`,
    `path:${safeJson(peerPath)}`,
    `wsPath:${safeJson(wsPath)}`,
    `iceEndpoint:${safeJson(iceEndpoint)}`,
    `secure:${secureExpr}`,
  ]

  if (Array.isArray(opts.stun) && opts.stun.length > 0) {
    fields.push(`stun:${safeJson(opts.stun)}`)
  }

  return [
    '<link rel="icon" type="image/svg+xml" href="/icon.svg">',
    '<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
    '<link rel="manifest" href="/manifest.webmanifest">',
    '<meta name="theme-color" content="#11151B">',
    '<meta name="apple-mobile-web-app-capable" content="yes">',
    '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">',
    '<meta name="apple-mobile-web-app-title" content="LUTANGAI">',
    `<script>window.LUTANGAI_SERVER={${fields.join(',')}};</script>`,
  ].join('\n    ')
}

export function injectServerConfig(html, opts) {
  const snippet = buildInjectedHead(opts)
  if (/<\/head>/i.test(html)) {
    return html.replace(/<\/head>/i, () => `    ${snippet}\n  </head>`)
  }
  return `${snippet}\n${html}`
}

/**
 * Mints time-limited coturn `use-auth-secret` HMAC-SHA1 TURN credentials.
 */
export function mintTurnCredentials({ urls, secret, ttlSec = 3600, nowSec = Math.floor(Date.now() / 1000) }) {
  const cleanUrls = Array.isArray(urls) ? urls.filter(Boolean) : parseUrlList(urls)
  if (!secret || cleanUrls.length === 0) return null
  const clampedTtl = Math.max(60, Math.min(86400, Math.round(Number(ttlSec) || 3600)))
  const expiry = nowSec + clampedTtl
  const username = `${expiry}:lutangai-${crypto.randomBytes(4).toString('hex')}`
  const credential = crypto.createHmac('sha1', secret).update(username).digest('base64')
  return {
    ttl: clampedTtl,
    expiresAt: expiry,
    iceServer: {
      urls: cleanUrls.length === 1 ? cleanUrls[0] : cleanUrls,
      username,
      credential,
    },
  }
}

export function createLutangaiServer(rawOpts = {}) {
  const port = rawOpts.port !== undefined ? Number(rawOpts.port) : Number(process.env.PORT ?? 9000)
  const host = String(rawOpts.host ?? process.env.HOST ?? '0.0.0.0')
  const peerPath = normalizeMountPath(rawOpts.peerPath ?? process.env.PEERJS_PATH ?? '/peerjs', '/peerjs')
  const wsPath = normalizeMountPath(rawOpts.wsPath ?? process.env.WS_PATH ?? '/ws', '/ws')
  const distDir = path.resolve(rawOpts.distDir ?? process.env.DIST_DIR ?? DEFAULT_DIST_DIR)
  const publicDir = path.resolve(rawOpts.publicDir ?? DEFAULT_PUBLIC_DIR)
  const sslKey = rawOpts.sslKey ?? process.env.SSL_KEY ?? ''
  const sslCert = rawOpts.sslCert ?? process.env.SSL_CERT ?? ''
  const proxied = parseBool(rawOpts.proxied ?? process.env.PROXIED, false)
  const allowDiscovery = parseBool(rawOpts.allowDiscovery ?? process.env.ALLOW_DISCOVERY, false)
  const signallingOnly = parseBool(rawOpts.signallingOnly ?? process.env.SIGNALLING_ONLY, false)
  const signalHost = rawOpts.signalHost ?? process.env.SIGNAL_HOST ?? ''
  const signalSecure =
    rawOpts.signalSecure !== undefined
      ? Boolean(rawOpts.signalSecure)
      : process.env.SIGNAL_SECURE !== undefined && process.env.SIGNAL_SECURE !== ''
        ? parseBool(process.env.SIGNAL_SECURE)
        : undefined
  const quiet = Boolean(rawOpts.quiet)
  const idleRoomMs = Number(rawOpts.idleRoomMs ?? process.env.ROOM_IDLE_MS ?? 15 * 60 * 1000)

  const stunEnv = process.env.STUN_URLS ? parseUrlList(process.env.STUN_URLS) : undefined
  const stun = rawOpts.stun ?? stunEnv

  const turnUrls = parseUrlList(rawOpts.turnUrls ?? process.env.TURN_URLS ?? process.env.TURN_URL)
  const turnSecret = String(rawOpts.turnSecret ?? process.env.TURN_SECRET ?? '')
  const turnTtlSec = Number(rawOpts.turnTtlSec ?? process.env.TURN_TTL_SEC ?? 3600)

  const useHttps = Boolean(sslKey && sslCert)
  const app = express()
  app.disable('x-powered-by')
  if (proxied) app.set('trust proxy', true)

  const server = useHttps
    ? https.createServer({ key: fs.readFileSync(sslKey), cert: fs.readFileSync(sslCert) }, app)
    : http.createServer(app)

  const activePeers = new Set()
  const startedAt = Date.now()
  const log = (...args) => {
    if (!quiet) console.log(...args)
  }
  const warn = (...args) => {
    if (!quiet) console.warn(...args)
  }

  // WebSocket room relay (/ws) using noServer: true so it shares the HTTP/HTTPS port cleanly with PeerJS
  const roomWss = new WebSocketServer({ noServer: true, maxPayload: 65536 })
  const roomRelay = createRoomRelay({ wss: roomWss, log, warn, idleRoomMs })

  // Health & diagnostics endpoint (CORS enabled so Vite dev or tools can check server reachability)
  app.get('/health', (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Cache-Control', 'no-store')
    const relayStats = roomRelay.stats()
    res.json({
      ok: true,
      name: 'lutangai-server',
      peerjsPath: peerPath,
      wsPath,
      peers: activePeers.size,
      wsClients: relayStats.clients,
      rooms: relayStats.rooms,
      lanAddresses: getLanAddresses(),
      iceAvailable: Boolean(turnSecret && turnUrls.length > 0),
      built: fs.existsSync(path.join(distDir, 'index.html')),
      signallingOnly,
      https: useHttps,
      uptime: Math.round((Date.now() - startedAt) / 1000),
    })
  })

  // Ephemeral ICE / TURN credential minting endpoint (never exposes permanent TURN_SECRET)
  app.get('/api/ice', (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Cache-Control', 'no-store')
    const iceServers = []
    if (Array.isArray(stun) && stun.length > 0) {
      iceServers.push({ urls: stun })
    }
    const minted = mintTurnCredentials({ urls: turnUrls, secret: turnSecret, ttlSec: turnTtlSec })
    if (minted) {
      iceServers.push(minted.iceServer)
    }
    res.json({
      ok: true,
      iceAvailable: Boolean(minted),
      ttl: minted?.ttl ?? 0,
      expiresAt: minted?.expiresAt ?? null,
      iceServers,
    })
  })

  // PeerJS signalling server with noServer: true to avoid upgrade-abort collisions with /ws
  let peerWss = null
  const peerServer = ExpressPeerServer(server, {
    path: '/',
    proxied,
    allow_discovery: allowDiscovery,
    corsOptions: { origin: true },
    createWebSocketServer: () => {
      peerWss = new WebSocketServer({ noServer: true })
      return peerWss
    },
  })

  peerServer.on('connection', (client) => {
    activePeers.add(client.getId())
    log(`[peer] + ${client.getId()} (${activePeers.size} online)`)
  })

  peerServer.on('disconnect', (client) => {
    activePeers.delete(client.getId())
    log(`[peer] - ${client.getId()} (${activePeers.size} online)`)
  })

  peerServer.on('error', (err) => {
    if (!quiet) console.error('[peer] error:', err?.message ?? err)
  })

  app.use(peerPath, peerServer)

  // Explicit WebSocket upgrade router separating /ws room relay from /peerjs signalling
  server.on('upgrade', (req, socket, head) => {
    let pathname = '/'
    try {
      pathname = new URL(req.url ?? '/', 'http://localhost').pathname
    } catch {
      socket.destroy()
      return
    }
    if (pathname === wsPath || pathname === `${wsPath}/`) {
      roomWss.handleUpgrade(req, socket, head, (ws) => {
        roomWss.emit('connection', ws, req)
      })
      return
    }
    if (peerWss && (pathname === peerPath || pathname.startsWith(`${peerPath}/`))) {
      peerWss.handleUpgrade(req, socket, head, (ws) => {
        peerWss.emit('connection', ws, req)
      })
      return
    }
    socket.destroy()
  })

  if (!signallingOnly) {
    // PWA service worker, web manifest, and icons from server/public
    if (fs.existsSync(publicDir)) {
      app.use(
        express.static(publicDir, {
          index: false,
          setHeaders(res, filePath) {
            if (filePath.endsWith('sw.js')) {
              res.setHeader('Content-Type', 'application/javascript; charset=utf-8')
              res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate')
            } else if (filePath.endsWith('.webmanifest')) {
              res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8')
              res.setHeader('Cache-Control', 'no-cache')
            } else if (filePath.endsWith('.svg')) {
              res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8')
            } else if (filePath.endsWith('.png')) {
              res.setHeader('Content-Type', 'image/png')
            }
          },
        }),
      )
    }

    // Built Vite assets
    const assetsDir = path.join(distDir, 'assets')
    if (fs.existsSync(assetsDir)) {
      app.use('/assets', express.static(assetsDir, { maxAge: '1y', immutable: true }))
    }
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir, { index: false }))
    }

    // SPA HTML entry with injected LUTANGAI_SERVER config
    app.get('*', (req, res, next) => {
      if (
        req.path === peerPath ||
        req.path.startsWith(peerPath + '/') ||
        req.path === wsPath ||
        req.path.startsWith(wsPath + '/') ||
        req.path.startsWith('/api/')
      ) {
        return next()
      }
      if (req.path === '/sw.js' || req.path === '/manifest.webmanifest' || req.path.startsWith('/assets/')) {
        return res.status(404).end()
      }
      const ext = path.extname(req.path)
      if (ext && ext !== '.html') return res.status(404).end()

      const indexFile = path.join(distDir, 'index.html')
      if (!fs.existsSync(indexFile)) {
        res.status(503).setHeader('Content-Type', 'text/html; charset=utf-8')
        res.send(
          `<!doctype html><meta charset="utf-8"><title>LUTANGAI Server</title>` +
            `<body style="font-family:system-ui,sans-serif;background:#171c24;color:#fff;padding:2rem">` +
            `<h1>LUTANGAI signalling server is running</h1>` +
            `<p>WebSocket relay (<code>${wsPath}</code>) and PeerJS signalling (<code>${peerPath}</code>) are active, but the game client has not been built yet.</p>` +
            `<p>Run <code>npm run build</code> in the project root, then reload this page.</p></body>`,
        )
        return
      }

      const rawHtml = fs.readFileSync(indexFile, 'utf8')
      const html = injectServerConfig(rawHtml, { peerPath, wsPath, iceEndpoint: '/api/ice', signalHost, signalSecure, stun })
      res.setHeader('Content-Type', 'text/html; charset=utf-8')
      res.setHeader('Cache-Control', 'no-cache')
      res.send(html)
    })
  } else {
    app.get('/', (_req, res) => {
      const relayStats = roomRelay.stats()
      res.json({
        name: 'lutangai-server',
        mode: 'signalling-only',
        peerjsPath: peerPath,
        wsPath,
        peers: activePeers.size,
        wsClients: relayStats.clients,
        rooms: relayStats.rooms,
      })
    })
  }

  const config = {
    port,
    host,
    peerPath,
    wsPath,
    distDir,
    publicDir,
    useHttps,
    proxied,
    allowDiscovery,
    signallingOnly,
    signalHost,
  }

  function start() {
    return new Promise((resolve, reject) => {
      const onError = (err) => {
        server.off('listening', onListen)
        reject(err)
      }
      const onListen = () => {
        server.off('error', onError)
        const address = server.address()
        const boundPort = typeof address === 'object' && address ? address.port : port
        resolve({ port: boundPort, host, protocol: useHttps ? 'https' : 'http' })
      }
      server.once('error', onError)
      server.once('listening', onListen)
      server.listen(port, host)
    })
  }

  function stop() {
    return new Promise((resolve, reject) => {
      roomRelay.closeAll()
      roomWss.clients?.forEach((ws) => ws.terminate?.())
      peerWss?.clients?.forEach((ws) => ws.terminate?.())
      server.close((err) => (err ? reject(err) : resolve()))
      server.closeAllConnections?.()
    })
  }

  return { app, server, peerServer, roomRelay, activePeers, config, start, stop }
}

function parseCliArgs(argv) {
  const opts = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const next = () => argv[++i]
    if (a === '--help' || a === '-h') opts.help = true
    else if (a === '--port' || a === '-p') opts.port = Number(next())
    else if (a.startsWith('--port=')) opts.port = Number(a.slice(7))
    else if (a === '--host') opts.host = next()
    else if (a.startsWith('--host=')) opts.host = a.slice(7)
    else if (a === '--path') opts.peerPath = next()
    else if (a.startsWith('--path=')) opts.peerPath = a.slice(7)
    else if (a === '--ws-path') opts.wsPath = next()
    else if (a.startsWith('--ws-path=')) opts.wsPath = a.slice(10)
    else if (a === '--room-idle-ms') opts.idleRoomMs = Number(next())
    else if (a.startsWith('--room-idle-ms=')) opts.idleRoomMs = Number(a.slice(15))
    else if (a === '--dist') opts.distDir = next()
    else if (a.startsWith('--dist=')) opts.distDir = a.slice(7)
    else if (a === '--ssl-key') opts.sslKey = next()
    else if (a === '--ssl-cert') opts.sslCert = next()
    else if (a === '--proxied') opts.proxied = true
    else if (a === '--allow-discovery') opts.allowDiscovery = true
    else if (a === '--signalling-only') opts.signallingOnly = true
    else if (a === '--signal') opts.signalHost = next()
    else if (a === '--quiet' || a === '-q') opts.quiet = true
  }
  return opts
}

function printHelp() {
  console.log(`LUTANGAI LAN & Signalling Server

Usage:
  node server/index.mjs [options]

Options:
  -p, --port <number>       Port to listen on (default: 9000, or PORT env)
      --host <address>      Bind address (default: 0.0.0.0, or HOST env)
      --path <path>         PeerJS mount path (default: /peerjs)
      --ws-path <path>      WebSocket room relay path (default: /ws)
      --room-idle-ms <ms>   Idle room timeout in ms (default: 900000)
      --dist <dir>          Built frontend directory (default: ./dist)
      --ssl-key <file>      Path to TLS private key (enables https / wss)
      --ssl-cert <file>     Path to TLS certificate (enables https / wss)
      --proxied             Trust reverse proxy headers (X-Forwarded-*)
      --allow-discovery     Enable PeerJS /peers listing endpoint
      --signalling-only     Only serve PeerJS, /ws relay, /api/ice, and /health
      --signal <host>       Override injected window.LUTANGAI_SERVER.signal
  -q, --quiet               Suppress connection logs
  -h, --help                Show this help`)
}

const selfPath = fileURLToPath(import.meta.url)
const entryPath = process.argv[1] ? path.resolve(process.argv[1]) : ''
const isMain = Boolean(
  entryPath &&
    (process.platform === 'win32'
      ? entryPath.toLowerCase() === selfPath.toLowerCase()
      : entryPath === selfPath),
)

if (isMain) {
  const cli = parseCliArgs(process.argv.slice(2))
  if (cli.help) {
    printHelp()
    process.exit(0)
  }

  const instance = createLutangaiServer(cli)
  instance
    .start()
    .then(({ port, protocol }) => {
      const built = fs.existsSync(path.join(instance.config.distDir, 'index.html'))
      const lan = getLanAddresses()
      console.log('')
      console.log('  LUTANGAI Server ready')
      console.log(`  Local:      ${protocol}://localhost:${port}`)
      if (lan.length > 0) {
        for (const item of lan) {
          console.log(`  LAN (${item.name}): ${protocol}://${item.address}:${port}`)
        }
      } else {
        console.log('  LAN:        (no external IPv4 interface detected)')
      }
      console.log(`  WS Relay:   ${instance.config.wsPath} (${protocol === 'https' ? 'wss' : 'ws'})`)
      console.log(`  Signalling: ${instance.config.peerPath} (${protocol === 'https' ? 'wss' : 'ws'})`)
      if (lan.length > 0) {
        console.log(`  In Multiplayer -> Servers, enter: ${lan[0].address}:${port}`)
        console.log('  Or open the LAN URL above directly on phones/laptops on the same Wi-Fi.')
      }
      if (!built && !instance.config.signallingOnly) {
        console.log('  Note: ./dist not found yet. Run "npm run build" to serve the game UI here too.')
      }
      console.log('')
    })
    .catch((err) => {
      if (err?.code === 'EADDRINUSE') {
        console.error(`Port ${instance.config.port} is already in use. Try: node server/index.mjs --port 9001`)
      } else {
        console.error('Failed to start LUTANGAI server:', err)
      }
      process.exit(1)
    })

  const shutdown = () => {
    instance.stop().then(() => process.exit(0)).catch(() => process.exit(1))
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}
