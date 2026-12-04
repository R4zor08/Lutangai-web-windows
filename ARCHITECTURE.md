# LUTANGAI — Technical Architecture

## 1. Preserved Technology Stack

- **UI Framework:** React `18.3.1` + TypeScript `5.9.3` (`strict: true`)
- **Styling & Animation:** Tailwind CSS v4 (`@tailwindcss/vite` `4.3.1`) + Framer Motion `11.18.2` + Lucide React icons
- **Build & Tooling:** Vite `8.3.2` (Rolldown bundler with `motion`, `peer`, and `vendor` chunk groups), Vitest `5.1.2` + `jsdom`, Node built-in `node:test`
- **Rendering:** Custom HTML5 Canvas 2D engine (`640 × 360` logical coordinate space scaled cleanly with DPR clamping)
- **Networking & Hosting:** WebSocket room relay (`ws`) for LAN, PeerJS `1.5.4` (WebRTC data channels) for Internet, Express `4.22.3` + `peer` `1.0.2` self-hosted signalling/PWA server

## 2. Module Responsibilities

### UI & Screen Routing (`src/248Qb35YXFVnUtBMXK6ZF5.prototype/` & `src/*.frame/`)
- `index.tsx` orchestrates screen transitions across 9 frames (`Title`, `Loading`, `MainMenu`, `RaceSetup`, `MultiplayerLobby`, `Race`, `Results`, `Leaderboards`, `Credits`), landscape lock prompts (`RotatePrompt`), Daily/Cup/Ghost lifecycles, and online room race start binding.
- `__mp-prototype-entry.tsx` provides standalone `/frames/:id` inspection routes for every screen.

### Custom Game Engine (`src/shared/game/`)
- `constants.ts`: Fixed logical world (`640×360`, `CHUNK_W = 640`, `TILE = 32`, `FLOOR_Y = 296`, `CEIL_Y = 64`, `RUNNER_W = 12`, `RUNNER_H = 18`, `DT = 1/60`, `TRAP_TIME = 2.5`).
- `physics.ts`: Deterministic `stepBody(body, geo, t, speed, ignoreSpikes)` shared identically by player simulation, remote extrapolation, AI look-ahead (`rollout`), and level generation validation (`search`). Handles horizontal blocking, `moverY` oscillating platforms (with `3.5px` contact stability probe), `flipZone` triggers, `spikeCycle` pop-up hazards, and out-of-bounds falls.
- `level.ts`: Seeded deterministic PRNG (`rng.ts`) + `GEN_VERSION = 'g5'` generator creating `640px` chunks incrementally (`generateFor`) or synchronously (`generateNext`). Runs BFS reachability validation (`proveChunk` & `proveSeam`) across multiple arrival phases and sprint speed multipliers (`SPRINT_CHECK = 1.4`) before accepting a chunk, falling back to safe open ground only if 14 attempts fail. Manages `geoAt()` neighbor-safe caching and `recycleChunks()` Endless memory cleanup.
- `ai.ts`: Predictive `rollout()` forward simulator and `updateBrain()` finite-state machine (`Ready`, `Running`, `Detecting`, `Evaluating`, `Switching`, `Falling`, `Recovering`, `Respawning`, `Eliminated`, `Finished`) governed by shared `ThinkBudget`.
- `race.ts`: Match simulation (`Race`), ruleset enforcement (`classic`, `elimination`, `knockout`, `chase`), `arcade` vs `gravity` separation, perfect-flip `closeCall`, sprint/overdrive/slipstream/bump/skill mechanics, host-authoritative input simulation (`enqueueInput`, `exportSnapshot`), guest prediction with rollback/replay (`queuePlayerAction`, `applySnapshot`), remote interpolation (`interpolateRemotes`), wall-clock visual timers (`tickVisuals`), and live/final `ranking()`.
- `render.ts` & `sprites.ts`: Parallax backdrop rendering, seamless procedural surface materials (`concrete`, `rust`, `stone`, `ruins`, `steel`, `violet`), off-screen culling, particle pools (`Particle`), sprite atlas frame mapping (`0` stance, `1–6` run, `7` flip, `8` tumble), and CSS outfit filter caching.
- `RaceView.tsx`: Canvas `requestAnimationFrame` accumulator loop stepping fixed `DT = 1/60` physics, keyboard/pointer handlers (guarded when `paused` or `menuOpen`), adaptive quality step-down, Web Audio music/SFX triggers, and high-frequency `LiveTick` / throttled `Hud` emission.

### Networking & Authority (`src/shared/net/`)
- `protocol.ts`: Protocol v3 with strict runtime validation (`parseMsg`, `isRacerAuthState`, `isNetState`), `InputMsg` / `SnapshotMsg` / `HostClosedMsg`, host `InputGuard` (monotonic `seq`, tick window `[hostTick-24, hostTick+10]`, 28 inputs/s cap, strike limit 40), `qualityForPing()`, plus the legacy `Referee`, `raceRules()`, `authoritativeOrder()`, `clockOffset()`, and synchronized `racePhase()`.
- `transport.ts`: `RoomTransport` abstraction with `WsRelayTransport` (server `/ws` relay, used for LAN when a server is configured) and `PeerTransport` (PeerJS/WebRTC, used for Internet and as the LAN fallback).
- `room.ts`: Host/guest lifecycle over either transport, 5-letter room codes, max 8 runners, rejoin token grace periods, bot-ID impersonation guard, ping/RTT clock synchronization with connection quality, immediate host-closed handling, a validated guest input queue (`takeGuestInputs`) and snapshot queue (`takeSnapshots`), and a `setTransportFactory` test hook.
- `servers.ts`: Server configuration (`window.LUTANGAI_SERVER` injection or manual `localStorage` override), `checkServerHealth()`, `fetchIceServers()` (Internet only; ephemeral TURN from `/api/ice`), `serverWsUrl()`, and invite URL parsing.

### Self-Hosted Signalling & PWA Server (`server/`)
- `server/index.mjs`: Express static file server with function-safe `injectServerConfig` (`window.LUTANGAI_SERVER`, escaped JSON `<`, Apple touch icon & manifest links; never TURN credentials), `ExpressPeerServer` at `/peerjs` and the room relay at `/ws` (both `noServer`, routed by pathname on one HTTP/HTTPS port), `/api/ice` ephemeral coturn HMAC credentials, `/health` diagnostics, and clean WebSocket shutdown.
- `server/rooms.mjs`: Room relay with 8-runner rooms, host-only broadcast, server-stamped guest sender, race lock with token-based rejoin, host-disconnect notice, heartbeat, 64 KB frame cap, and idle-room reaper.
- `server/public/`: `manifest.webmanifest`, `sw.js` (bypassing `/peerjs` & `/health` from service worker cache), vector `icon.svg`/`icon-maskable.svg`, and rasterized `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, and `apple-touch-icon.png`.
