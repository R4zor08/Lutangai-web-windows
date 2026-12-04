# Changelog

## [0.10.0-phase5] — Production Multiplayer Networking

### Added
- **WebSocket room relay** (`server/rooms.mjs`, `/ws`): 5-character rooms, 8 runners, host-only broadcast, server-stamped guest sender, race lock with 25 s token rejoin, immediate `host-closed`, 15 s heartbeat, 64 KB frame cap, malformed-JSON handling, and idle-room cleanup (`ROOM_IDLE_MS` / `--room-idle-ms`, `WS_PATH` / `--ws-path`).
- **`GET /api/ice`**: ephemeral coturn `use-auth-secret` credentials from `TURN_SECRET`, `TURN_URLS`/`TURN_URL`, `TURN_TTL_SEC`, plus `STUN_URLS`. Permanent TURN secrets are never injected into HTML or sent to clients.
- **`/health`** now reports `wsPath`, `wsClients`, `rooms`, `lanAddresses`, `iceAvailable`, `https`, `signallingOnly`, `uptime`.
- **Dual transports** (`src/shared/net/transport.ts`): `WsRelayTransport` for LAN with a configured server, `PeerTransport` (PeerJS/WebRTC) for Internet and fallback; `fetchIceServers` for Internet only.
- **Protocol v3** (`PROTOCOL_VERSION = 3`): `input`, `snapshot`, `host-closed`, `InputGuard` (monotonic seq, tick window, 28/s rate cap, strikes), `qualityForPing`, optional `rtt` on `ping`.
- **Input-based host-authoritative simulation** for up to 8 racers (humans + bots), guest prediction with rollback and deterministic replay, remote interpolation (`INTERP_TICKS = 3`, `MAX_EXTRAP_TICKS = 9`), and wall-clock visual timers (`tickVisuals`).
- **UI telemetry**: ping and quality badges in the lobby and race, LAN/relay notices, "Check server" in Servers (relay path, open rooms, LAN addresses, TURN readiness), reconnecting banner, host-closed notice on Results.
- **Tests**: `tests/net-sync.test.ts` (7), `tests/net-room.test.ts` (9), 9 more in `tests/protocol.test.ts`, and 13 more in `server/server.test.mjs` (22 total).
- **Docs**: rewritten `server/README.md` (LAN steps, Windows Firewall via PowerShell and GUI, AP isolation, HTTP vs HTTPS and PWA notes, coturn setup, env/CLI table), updated `README.md`, `ARCHITECTURE.md`, `DEVELOPMENT_ROADMAP.md`, `GAME_DESIGN.md`, and a physical-device checklist in `PHASE_STATUS.md`.

### Changed
- `/peerjs` and `/ws` share one port through `noServer` WebSocket servers routed by pathname.
- Service worker bypasses `/ws` and `/api/`.
- `injectServerConfig` now injects `signal`, `path`, `wsPath`, `iceEndpoint`, `secure`, and optional `stun` only.
- The host simulates every human runner from validated inputs; legacy `state`/`knock` messages remain only for compatibility.
- `tests/maps.test.ts` places the online guest runner directly (the host no longer takes remote state for humans).

### Fixed
- Rollback replay now re-applies unacknowledged inputs after an equal-tick snapshot, resets the switch cooldown before replaying, and no longer duplicates finish or elimination order entries.

### Known limitations
- Physical-device, hotspot, and cross-NAT/TURN verification is pending (`PHASE_STATUS.md`, section 7.4).
## [0.9.2-audit] — Phases 1–4 Pre-Development Audit & Validation

### Added
- Root Phase 1–4 documentation: `GAME_DESIGN.md`, `ARCHITECTURE.md`, `DEVELOPMENT_ROADMAP.md`, `CHANGELOG.md`, `PHASE_STATUS.md`, and expanded `README.md`.
- Automated Vitest regression suite (`vitest.config.ts` + `tests/gameplay.test.ts`, `tests/ai.test.ts`, `tests/maps.test.ts`, `tests/protocol.test.ts`, `tests/ui.test.tsx`) plus expanded `server/server.test.mjs` coverage (`typecheck` and `test` scripts in `package.json`).
- Rasterized PWA icons in `server/public/`: `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, and `apple-touch-icon.png`.

### Fixed
- **Environment & Build (Phase 1):** Fixed `tsconfig.json` & `src/vite-env.d.ts`, Tailwind v4 `@custom-variant upright` block syntax, and Vite 8 Rolldown `codeSplitting` configuration.
- **PWA & Signalling Server (Phase 1):** Added `viewport-fit=cover`, `theme-color`, and inline SVG favicon in `index.html`; fixed `injectServerConfig` `$&` string-replacement vulnerability and escaped `<` inside injected config JSON; added `apple-touch-icon` and `image/png` serving; added `/peerjs` bypass in `server/public/sw.js`; cleared `?room=` parameters from dynamic `manifest` `start_url` and narrowed `isStandalone()` fullscreen check in `src/shared/game/install.ts`; terminated WebSocket clients cleanly on `server.stop()`.
- **UI/UX & Navigation (Phase 2):** Stopped `RotatePrompt` pointer and keyboard events from bubbling to `Title`/`Loading`/`MainMenu`/`RaceView`, added `isUpright()` guards on `Title`/`Loading`/`MainMenu`/`RaceView` listeners, fixed missing space before `<br />` and silent missing `screen.orientation.lock` fallback, fixed `RotatePrompt` horizontal/vertical fit on short portrait viewports, and added auto-pause when rotating offline races into portrait; fixed `MainMenu` focused non-nav button `Enter`/`Space` hijacking, `short:` runner button overlap, and `MobileMenu` stage/sheet overflow at `545–640px` heights; fixed `SettingsPanel` `"Also ..."` duplicate/bound-key subtitles; fixed `RaceSetup`/`MultiplayerLobby` `MapThumb` flex squashing and `#room-code` clipping/contrast on `short` landscape; preserved Points Cup runner/nickname changes in `saveProfile()`; immediately repainted `RunnerSprite` on `wearOutfit()`; tightened `LessonCard`/`RaceProgress` in `short:` viewports and cleanly faded HUD behind the `Pause` overlay; fixed frame glob path in `__mp-prototype-entry.tsx`; highlighted `Insane` track selection in `RaceSetup`; fixed 7-item `OUTFITS` grid layout; separated `Results` personal best keys by `${length}.${track}.${style}` and gated writes on `live`; animated cup champion sprite in `Results` and enabled desktop left-pane scroll; fixed `RaceProgress` vs HUD overlap across `640–960px` viewports; added safe-area padding on Race HUD; preserved `dailySeed()` on Daily Run restart; forced `arcade` style when launching `Tutorial`; passed `menuOpen` to `RaceView`.
- **Gameplay, Physics & Networking (Phase 3):** Stabilized `stepBody` ground contact over oscillating moving platforms; fixed Tutorial rival name to always be `'Bolt'` matching `LESSONS` 8/10/12; prevented premature `"GRAPHICS LOWERED"` downgrades (`1.5s` warmup, `dt < 0.08`, two consecutive `3s` windows `< 30` fps); added `finishTime` to `HudRacer` and sorted finished standings by finish time; blocked canvas/keyboard inputs when `paused` or `menuOpen`; offset remote emote bubbles above player tags; rejected `bot-` guest ID impersonation in `room.ts`; updated `Referee.checkKnock` to permit same-cast `quake` multi-target bursts and aligned `raceRules` Endless speed base with `level.speedMax`; fixed `limitedLives` and `onDeath` ordering so Endless / Elimination knock out immediately on first wipeout; updated `applyRemote` checkpoint tracking for online Endless recycling; fixed `closeCall` speed window, mover support checks, and retracted pop-up spike filtering; cleared queued AI switches on `knockUp`.
- **Maps, Procedural Gen & Rendering (Phase 4):** Fixed `geoAt` frontier cache poisoning before chunk `i+1` exists; prevented stepped height dropouts on last column and `'hang'` leaks on `Easy` track; fixed `island`/`spikedIsland` skipped column `i + w` pit/wall overlap; excluded `popSpikes` and `flipZone` columns from `placePads`/`placeOrbs`; added vertical track-corridor validation on `search` exit and `SPRINT_CHECK` verification on timed seams; aligned Endless `speedMax` with `TRACKS[track].speed`; excluded the `finish` chunk from `difficultyCurve`; fixed `render.ts` floater/mover trim consistency, chunk seam texture continuity, and mover viewport culling; pruned `warned` indices during Endless chunk recycling.

## [0.9.2] — Magic Patterns Baseline Export
- Initial Magic Patterns export implementing Phases 1–4 UI frames, Canvas 2D engine, 8 runners, 6 official maps, 4-tier predictive AI, PeerJS multiplayer, and bundled LAN/PWA server.
