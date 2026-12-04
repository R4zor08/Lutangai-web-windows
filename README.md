# LUTANGAI

**Flip. Run. Survive. Win.**

LUTANGAI is a gravity-switching arcade racer built with React, TypeScript, Tailwind CSS, Framer Motion, Vite, a custom 60 Hz Canvas 2D game engine, procedural validated track generation, predictive look-ahead AI, and host-authoritative multiplayer for up to 8 racers over a WebSocket LAN relay or PeerJS/WebRTC.

## Documentation

- [Game Design](./GAME_DESIGN.md) — Core mechanics, modes, rulesets, characters, maps, AI tiers, and HUD
- [Architecture](./ARCHITECTURE.md) — Engine simulation, procedural level generation, AI planner, networking, and server
- [Development Roadmap](./DEVELOPMENT_ROADMAP.md) — Phase breakdown (Phases 1–5 implemented; Phase 5 awaits physical-device verification)
- [Phase Status](./PHASE_STATUS.md) — Phase 1–4 audit plus the Phase 5 networking report and physical-device checklist
- [Changelog](./CHANGELOG.md) — Export baseline, Phases 1–4 audit fixes, and Phase 5 networking
- [Server & LAN Setup](./server/README.md) — Self-hosted /ws room relay, PeerJS signalling, LAN play, Windows Firewall, TLS, ephemeral TURN, and PWA hosting

## Requirements

- **Node.js** 20+ (verified on Node `v24.18.0` and npm `12.0.2`)
- Modern Chromium/Firefox/Safari browser with Canvas 2D, Web Audio, and WebRTC support

## Scripts

```bash
npm install          # Install dependencies using package-lock.json
npm run dev          # Start Vite development server (port 5173)
npm run typecheck    # Strict TypeScript check (tsc --noEmit)
npm test             # Run Vitest game/AI/map/protocol/UI suites + Node server tests
npm run build        # Build production bundle into dist/
npm run preview      # Preview production dist/ bundle via Vite
npm run server       # Start local Express + /ws room relay + PeerJS signalling + /api/ice + PWA server (port 9000)
npm start            # Build dist/ and start server/index.mjs
```

## Project Structure

```text
lutangai/
├── index.html                                 # Vite HTML entry, viewport-fit=cover, inline favicon
├── package.json / package-lock.json           # Dependencies & npm scripts (npm lockfile preserved)
├── tsconfig.json / vite.config.ts / vitest.config.ts
├── server/
│   ├── index.mjs                              # Express static host, PeerJS signalling, /ws relay wiring, /api/ice, /health, config injection
│   ├── rooms.mjs                              # WebSocket room relay (rooms, 8-runner cap, grace reconnect, heartbeat, idle reaper)
│   ├── server.test.mjs                        # Node test runner suite for HTTP, PWA, ICE, and the /ws relay
│   └── public/                                # PWA manifest.webmanifest, sw.js, SVG & PNG icons
├── src/
│   ├── 248Qb35YXFVnUtBMXK6ZF5.prototype/      # Top-level app shell, frame router, CSS theme, RotatePrompt
│   ├── *.frame/                               # 9 screen modules (Title, Loading, MainMenu, RaceSetup, Lobby, Race, Results, Leaderboards, Credits)
│   └── shared/
│       ├── assets/                            # Local bundled character atlases/portraits (.webp) & map backdrops (.jpg)
│       ├── game/                              # Custom 60 Hz physics, level generator, AI, Canvas renderer, audio, profile, sprites
│       ├── net/                               # Protocol v3, InputGuard, RoomTransport (WsRelayTransport / PeerTransport), room state, server settings
│       └── ui/                                # Shared UI components (ArcadeButton, Logo, MapThumb, RunnerSprite, StepButton)
└── tests/                                     # Vitest regression suites (gameplay, ai, maps, protocol, net-sync, net-room, ui)
```

## Multiplayer (up to 8 racers)

- Host-authoritative, input-based simulation: guests send inputs, the host simulates every human and bot at 60 Hz and
  broadcasts snapshots; guests predict, reconcile and interpolate. Protocol version 3.
- **LAN (Wi-Fi / hotspot IP):** run `npm start` on a PC, put every device on the same Wi-Fi or hotspot, and open the
  printed LAN URL (for example `http://192.168.43.1:9000` on an Android hotspot, `http://192.168.1.20:9000` on Wi-Fi).
  The Multiplayer LAN panel uses that IP address directly over the server's `/ws` relay, so no internet, STUN, TURN or
  WebRTC is needed. A bare IP (`192.168.43.1`) works; `:9000` is added automatically.
- **Internet:** PeerJS/WebRTC with STUN, and optional ephemeral TURN credentials from `/api/ice`.
- The lobby shows ping and connection quality; guests are told immediately if the host leaves; a dropped racer can rejoin
  a running race within 25 seconds.
- Windows Firewall setup, HTTPS/PWA notes and coturn setup are in [server/README.md](./server/README.md).
- Automated tests cover the relay, protocol, prediction/reconciliation and room lifecycle. **Physical-device testing
  (phones, hotspot, cross-NAT) is still pending**; see the checklist in [PHASE_STATUS.md](./PHASE_STATUS.md).