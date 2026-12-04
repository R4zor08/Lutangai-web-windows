# LUTANGAI Server

Self-hosted game server for **LUTANGAI**. One Node process provides:

- the built game (`dist/`) as a PWA (`/manifest.webmanifest`, `/sw.js`),
- a **WebSocket room relay** at `/ws` for reliable LAN play with no internet, STUN, TURN or WebRTC,
- a **PeerJS signalling server** at `/peerjs` for Internet peer-to-peer rooms,
- an **ephemeral TURN credential endpoint** at `/api/ice`,
- a **`/health`** diagnostics endpoint.

## Quick start

From the repository root:

```bash
npm install
npm start          # builds dist/ and serves on 0.0.0.0:9000
npm run server     # serve only (no rebuild)
```

The console prints the `Local` and `LAN` URLs. Open the LAN URL on every device.

## How multiplayer works (Phase 5)

Every match is **host-authoritative**. Guests send only small *input* messages (`switch`, `sprint`,
`skill`, `emote`) tagged with a simulation tick and a sequence number. The host validates them (monotonic
sequence, tick window, rate cap), runs the full 60 Hz simulation for every human and bot runner (up to 8
racers), and broadcasts snapshots (about 25 per second, immediately on important state changes). Guests
predict their own runner, reconcile against each snapshot (rollback and deterministic replay of unacknowledged
inputs), and interpolate everyone else a few ticks in the past.

Two transports carry those messages:

| Network chosen in the lobby | Server configured in the game | Transport |
| --- | --- | --- |
| **LAN (same Wi-Fi)** | yes (page served by this server, or set under Multiplayer, Servers) | `/ws` room relay |
| **LAN** | no | PeerJS with no ICE servers (may not work on every network) |
| **Internet** | any | PeerJS/WebRTC with STUN, plus TURN from `/api/ice` when configured |

The `/ws` relay forwards opaque game messages between the host and guests, so it needs no WebRTC at all. That
is why it is the recommended way to play on a LAN, a phone hotspot or Wi-Fi without internet.

## Playing on LAN (no internet)

1. Connect the host PC and all phones/laptops to the same Wi-Fi network or mobile hotspot.
2. Start the server (`npm start`) and note the **LAN URL** it prints (for example `http://192.168.1.20:9000` on Wi-Fi,
   `http://192.168.43.1:9000` on an Android hotspot, `http://172.20.10.1:9000` on an iPhone hotspot).
3. Open that URL on every device. LAN in Multiplayer connects straight to that IP address over the `/ws` relay; the
   printed address is filled in for you when the page was opened from it.
4. On one device choose **Multiplayer -> LAN (Wi-Fi / hotspot IP) -> Create LAN room** and share the 5-letter code
   (or the invite link, which already carries the host IP).
5. On the other devices choose **Multiplayer -> LAN (Wi-Fi / hotspot IP)**, confirm the **Host IP address** field shows
   the same IP (type it and press **Save IP** if it is empty), then **Join LAN room** with the code.
6. Check the lobby: each runner shows a ping and a connection-quality badge (good, fair, poor).

> **Using the Vite dev server instead?** Run `npm run server` in one terminal and `npm run dev` in another. In the
> game open **Multiplayer -> Servers**, enter `<your-ip>:9000` (or `localhost:9000`), press **Save**, then
> **Check server**. That button calls `/health` and shows the relay path, open rooms, LAN addresses and whether
> TURN is configured.

## Windows Defender Firewall

If phones cannot open `http://<your-ip>:9000`, Windows is almost certainly blocking inbound TCP 9000. Allow it for
**Private** networks only.

**PowerShell (run as Administrator):**

```powershell
New-NetFirewallRule -DisplayName "LUTANGAI server (TCP 9000)" `
  -Direction Inbound -Action Allow -Protocol TCP -LocalPort 9000 -Profile Private

# remove it later
Remove-NetFirewallRule -DisplayName "LUTANGAI server (TCP 9000)"
```

**Windows Security GUI:**

1. Open **Windows Security -> Firewall & network protection -> Advanced settings**.
2. **Inbound Rules -> New Rule... -> Port -> TCP -> Specific local ports: `9000`**.
3. **Allow the connection**, tick **Private** only (leave Domain and Public unticked), name it `LUTANGAI server`.

If you used a different `--port`, use that number instead. When Windows first runs `node.exe` it may also show an
"Allow access" prompt: choose **Private networks**.

Other things that block LAN play:

- Your Wi-Fi is set to the **Public** profile in Windows. Change it to **Private** (Settings -> Network & internet ->
  Wi-Fi -> your network -> Network profile type), or the rule above will not apply.
- **AP / client isolation** on routers, guest Wi-Fi, office or school networks and some hotels keeps devices from
  seeing each other. Use a phone hotspot or a home router with isolation off.
- Mobile hotspots: the PC joins the phone's hotspot, and the PC's address is the one the server prints.
- VPN software can hide the real LAN interface. If several `LAN (...)` addresses are printed, use the one on the
  same subnet as the phones (for example `192.168.x.x`).

Quick reachability checks from a phone browser: `http://<your-ip>:9000/health` should return JSON with `"ok": true`.

## Options and environment variables

| Flag | Env var | Default | Description |
| --- | --- | --- | --- |
| `-p, --port` | `PORT` | `9000` | HTTP/WS port to listen on (`0` picks a free port) |
| `--host` | `HOST` | `0.0.0.0` | Interface to bind |
| `--path` | `PEERJS_PATH` | `/peerjs` | PeerJS signalling mount path |
| `--ws-path` | `WS_PATH` | `/ws` | WebSocket room relay path |
| `--room-idle-ms` | `ROOM_IDLE_MS` | `900000` | Rooms with no traffic for this long are closed (15 min) |
| `--dist` | `DIST_DIR` | `../dist` | Built frontend directory |
| `--ssl-key` | `SSL_KEY` | none | TLS private key (enables HTTPS / WSS) |
| `--ssl-cert` | `SSL_CERT` | none | TLS certificate (enables HTTPS / WSS) |
| `--proxied` | `PROXIED` | `false` | Trust `X-Forwarded-*` behind Nginx/Caddy/Cloudflare |
| `--allow-discovery` | `ALLOW_DISCOVERY` | `false` | Enable PeerJS `/peers` listing |
| `--signalling-only` | `SIGNALLING_ONLY` | `false` | Serve only `/peerjs`, `/ws`, `/api/ice`, `/health` |
| `--signal` | `SIGNAL_HOST` | none | Override injected `window.LUTANGAI_SERVER.signal` |
| none | `SIGNAL_SECURE` | auto | Force injected `secure` true/false |
| `-q, --quiet` | none | off | Suppress connection logs |
| none | `STUN_URLS` | none | Comma/newline separated STUN URLs, injected and returned by `/api/ice` |
| none | `TURN_SECRET` | none | coturn `static-auth-secret`; **server-side only** |
| none | `TURN_URLS` (or `TURN_URL`) | none | Comma/newline separated TURN URLs |
| none | `TURN_TTL_SEC` | `3600` | Lifetime of minted credentials (60 to 86400) |

### Endpoints

| Endpoint | Purpose |
| --- | --- |
| `GET /health` | `ok`, `name`, `peerjsPath`, `wsPath`, `peers`, `wsClients`, `rooms`, `lanAddresses`, `iceAvailable`, `built`, `signallingOnly`, `https`, `uptime` |
| `GET /api/ice` | `{ ok, iceAvailable, ttl, expiresAt, iceServers }` with STUN and a fresh ephemeral TURN credential |
| `WS /ws` | Room relay (`create`, `join`, `relay`, `host-close`, `room-state`, `ws-ping`) |
| `WS /peerjs` | PeerJS signalling |

The relay enforces: 5-character room codes, at most **8 runners** per room (host plus 7 guests), host-only
broadcast, guest messages stamped with the server-assigned sender (no spoofing), a lock while a race is running
(only a guest holding its rejoin token can come back, within a 25 second grace period), an immediate `host-closed`
notice when the host disconnects, a 15 second ping/pong heartbeat, a 64 KB message cap, malformed-JSON handling and
idle-room cleanup.

## HTTP vs HTTPS, PWA and browsers

- **Service workers and PWA install need a secure context.** `http://<lan-ip>:9000` is *not* one, so the app still
  runs and plays but cannot be installed or cached offline from a LAN IP. `http://localhost` is exempt.
- **LAN rooms over plain http need no WebRTC at all**, because they use the `/ws` relay. Internet rooms use WebRTC
  and are best served over HTTPS.
- A page served over **https** cannot open an insecure `ws://` connection (mixed content). Serve the server itself over
  HTTPS (`--ssl-key`/`--ssl-cert`) or put it behind a TLS proxy, and the client uses `wss://` automatically.
- For HTTPS on a LAN without a public domain, use a locally trusted certificate (for example created with `mkcert`)
  and install its root certificate on the phones, otherwise browsers show a warning.
- iOS Safari and Chrome on Android both support WebSocket. Behaviour on real phones has not been verified yet; see
  the physical-device checklist in `PHASE_STATUS.md`.

HTTPS with a reverse proxy:

```bash
# Caddy
caddy reverse-proxy --from your.domain --to localhost:9000
# then start the server with --proxied (or PROXIED=1)
```

In **Multiplayer -> Servers**, tick **Secure (https / wss)** when connecting manually to an HTTPS server.

## TURN for Internet play (coturn)

Direct WebRTC between two devices behind strict NATs or mobile carrier networks often fails without a TURN relay.
LUTANGAI mints **time-limited credentials** per request at `/api/ice`, using coturn's `use-auth-secret` scheme:

```
username   = "<unix-expiry>:lutangai-<random>"
credential = base64( HMAC-SHA1( TURN_SECRET, username ) )
```

The permanent `TURN_SECRET` never leaves the server and is never written into the HTML or sent to clients. Only the
Internet network option fetches `/api/ice`; LAN keeps an empty ICE list.

1. Install coturn on a public host and put this in `turnserver.conf`:

   ```ini
   listening-port=3478
   tls-listening-port=5349
   fingerprint
   use-auth-secret
   static-auth-secret=CHANGE_ME_TO_A_LONG_RANDOM_VALUE
   realm=turn.example.com
   total-quota=100
   no-multicast-peers
   no-cli
   ```

2. Open UDP/TCP 3478 (and 5349 for TLS, plus your relay port range) on that host.
3. Start LUTANGAI with the same secret:

   ```powershell
   $env:TURN_SECRET = "CHANGE_ME_TO_A_LONG_RANDOM_VALUE"
   $env:TURN_URLS   = "turn:turn.example.com:3478,turns:turn.example.com:5349"
   $env:STUN_URLS   = "stun:turn.example.com:3478"
   npm run server
   ```

4. Check `http://localhost:9000/health` shows `"iceAvailable": true` and that `/api/ice` returns a TURN entry.
   In the game, **Multiplayer -> Servers -> Check server** also reports "TURN ready".

TURN is optional. If it is not configured, Internet rooms still try direct WebRTC with STUN only.

## Troubleshooting

| Symptom | Likely cause and fix |
| --- | --- |
| Phones cannot open the LAN URL | Windows Firewall (see above), Public network profile, or AP isolation |
| "Could not reach the LUTANGAI server" | Server not running, wrong IP, or phone on a different network |
| "No LAN room with code ..." | Host created an Internet room instead of a LAN room, or the code was mistyped |
| Lobby shows "poor" connection | Weak Wi-Fi signal or crowded channel; move closer or use a 5 GHz hotspot |
| Guest dropped mid-race | They are held for 25 seconds and rejoin automatically with the same identity |
| Everyone is kicked back to the lobby | The host closed the tab, locked the phone or lost Wi-Fi; guests are told immediately |
| Port already in use | `node server/index.mjs --port 9001` |
