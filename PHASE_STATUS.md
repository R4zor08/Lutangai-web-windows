# LUTANGAI — Phase Completion Report (Phases 1–4)

**Audit Date:** December 3, 2026  
**Game Version:** `v0.9.2`  
**Phase 5 Readiness:** **Ready to proceed to Phase 5**, with hardware-only mobile touch/PWA and live multi-device WebRTC ICE field checks noted below under `Blocked by unavailable tools or devices`.

---

## 1. Phase-by-Phase Requirement Classification

### Phase 1 — Project Foundation

| Requirement | Classification | Verification Evidence |
| --- | --- | --- |
| Project structure & preserved stack (React 18, TypeScript, Tailwind v4, Framer Motion, Vite 8, Canvas 2D, PeerJS) | **Completed and verified** | Preserved existing architecture & `package-lock.json`; verified with `tsc --noEmit` and `vite build` (`1.27s`). |
| Development environment, dependencies, dev server & production build | **Completed and verified** | Node `v24.18.0`, npm `12.0.2`, TypeScript `5.9.3`; `vite --port 5174` returned HTTP 200 on `/` and `/frames/mseL9tz4HyKfns3EstwMha`; `vite build` cleanly emitted `dist/`. |
| Documentation (`README.md`, `GAME_DESIGN.md`, `ARCHITECTURE.md`, `DEVELOPMENT_ROADMAP.md`, `PHASE_STATUS.md`, `CHANGELOG.md`) | **Completed and verified** | Created missing docs and updated `README.md` & `PHASE_STATUS.md` against actual codebase symbols and test outputs. |
| Self-hosted Express + PeerJS server (`server/index.mjs`, config injection, `/health`, WS relay) | **Completed and verified** | `node --test server/server.test.mjs` (9/9 passed) + live smoke check on port `9001` (`/health`, `/`, `/icon-192.png`). |
| PWA metadata, manifest, icons (`icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`), and SW `/peerjs` bypass | **Completed and verified** | Assets generated, served with `image/png`, validated in `server/server.test.mjs`, and `start_url` / `isStandalone()` fixed in `install.ts`. |
| Physical mobile PWA install & native `screen.orientation.lock` on iOS/Android hardware | **Blocked by unavailable tools or devices** | No physical touch phone/tablet attached in workspace; verified CSS variants (`short`, `upright`) and `RotatePrompt` DOM behavior in JSDOM. |

### Phase 2 — UI/UX and Visual Assets

| Requirement | Classification | Verification Evidence |
| --- | --- | --- |
| All 9 UI screens (`Title`, `Loading`, `MainMenu`, `RaceSetup`, `MultiplayerLobby`, `Race`, `Results`, `Leaderboards`, `Credits`) | **Completed and verified** | Standalone `/frames/:id` routes fixed (`__mp-prototype-entry.tsx`), JSDOM UI interaction suite (`tests/ui.test.tsx`, 9/9 passed), and live headless Chromium inspection across `976x420`, `700x560`, and `360x540`. |
| Character designs, 8 sprite atlases, portraits, and 9-pose frame mapping (`sprites.ts`, `RunnerSprite`) | **Completed and verified** | Verified all 16 `.webp` files on disk (`tests/maps.test.ts`), cup victory sprite animation fix (`Results`), immediate `wearOutfit()` listener updates (`sprites.ts`), and 7-item `OUTFITS` grid layout. |
| Map selection, 7 local `.jpg` backdrops, difficulty curve preview & `Insane` track highlight | **Completed and verified** | Verified all 7 `.jpg` assets on disk (`tests/maps.test.ts`), `RaceSetup` & `MultiplayerLobby` `MapThumb` aspect preservation (`shrink-0`), `#room-code` fit, `RaceSetup` interactions (`tests/ui.test.tsx`), and `difficultyCurve` excluding finish chunk. |
| Race intro, starting-line sequence, 3-light countdown (`StartSequence`), gameplay HUD & `RaceProgress` tracker | **Completed and verified** | Verified `StartSequence`, `RaceProgress` DOM updates (`tests/ui.test.tsx`), safe-area HUD padding, compact `short:` `LessonCard`/`RaceProgress`, clean `Pause` HUD hiding, offline portrait auto-pause, and responsive `640–960px` width guards. |
| Victory screen, match standings (`FinalStandings`), PB key separation (`length.track.style`) & desktop scroll | **Completed and verified** | Verified `Results` PB gating (`live` prop) and key separation in `tests/ui.test.tsx`; standings sorted by `finishTime`; Points Cup runner/nickname profile persistence. |
| Live desktop/viewport Chromium inspection & screenshot verification | **Completed and verified** | Inspected live rendered screens in Chromium across `976x420` (`short`), `700x560`, and `360x540` (`upright`) for `MainMenu`, `SettingsPanel`, `MobileMenu`, `RotatePrompt`, `RaceSetup`, `MultiplayerLobby`, and Tutorial `Race`. |

### Phase 3 — Core Gameplay and AI

| Requirement | Classification | Verification Evidence |
| --- | --- | --- |
| Automatic running, gravity switching (`doSwitch`), floor/ceiling running & single mid-air rescue flip | **Completed and verified** | Verified in `tests/gameplay.test.ts` against `stepBody`, `canSwitch`, and `doSwitch`. |
| Collision detection (solids, blocking/trapped, static spikes, pop-up spikes, flip zones, oscillating movers, out-of-bounds falls) | **Completed and verified** | Fixed `stepBody` mover ground-contact stability probe (`3.5px` reach); all collision types verified in `tests/gameplay.test.ts`. |
| Checkpoints, 3-life respawning, sudden-death elimination (`endless` & `elimination`), Knockout & Chase | **Completed and verified** | Fixed `limitedLives` & `onDeath` ordering in `race.ts`; all rules verified in `tests/gameplay.test.ts`. |
| Race timers, finish-line detection (`finishX`), rankings (`ranking()`, `standings()`), Pause/Resume & Restart (incl. Daily seed) | **Completed and verified** | Added `menuOpen` input guard (`RaceView.tsx`), `fixedSeed` (`Race`), and `finishTime` on `HudRacer`; verified in `tests/gameplay.test.ts`. |
| Keyboard controls & Touchscreen button/pointer controls | **Completed and verified** | Keyboard/pointer gating (`paused` / `menuOpen`) and action dispatch verified in code and JSDOM; physical touch device hardware noted below. |
| Physical touchscreen ergonomics & haptic vibration (`navigator.vibrate`) | **Blocked by unavailable tools or devices** | No physical mobile touch device available in this environment. |
| All game modes (`solo`, `endless`, `tournament`, `practice`, `tutorial`, `daily`, `online`) | **Completed and verified** | Fixed Tutorial mode forced Arcade config; verified Solo, Endless, Cup, Practice, Knockout, Chase in `tests/gameplay.test.ts`; protocol/Referee in `tests/protocol.test.ts`. |
| Classic Gravity Race purity (`style: 'gravity'`) | **Completed and verified** | Verified `arcade === false`, `skillsOn === false`, `speedMult === 1` across boosts/pads/slipstream/bumps/skills in `tests/gameplay.test.ts`. |
| Four AI difficulty levels (`easy`, `normal`, `hard`, `expert`), predictive `rollout()`, 1–7 opponents & stuck recovery | **Completed and verified** | Verified profile monotonicity, 1–7 distinct opponents, obstacle navigation, budget deferral, and `knockUp` plan clearing in `tests/ai.test.ts`. |
| Live multi-device WebRTC DataChannel gameplay across separate physical devices / NATs | **Blocked by unavailable tools or devices** | Local WebSocket PeerJS signalling relay (`server/server.test.mjs`) and `Referee`/`protocol.ts` (`tests/protocol.test.ts`) passed, while live two-browser WebRTC ICE pairing was not run on separate hardware. |

### Phase 4 — Maps and Procedural Generation

| Requirement | Classification | Verification Evidence |
| --- | --- | --- |
| All 6 official maps (`first-run`, `the-crossing`, `split-passage`, `broken-grounds`, `final-stretch`, `endless-run`) & local assets | **Completed and verified** | Verified definitions, assets on disk, and chunk/track generation for all 6 maps in `tests/maps.test.ts`. |
| Seed determinism across multiple seeds & track difficulties | **Completed and verified** | Identical seed geometry, checkpoints, `finishX`, and features verified across all 6 maps in `tests/maps.test.ts`. |
| Safe starting areas, reachable finish lines, seamless transitions & `geoAt` cache integrity | **Completed and verified** | Fixed `geoAt` frontier cache poisoning, `island` column `i + w`, Easy `hang` leak, and `search` vertical exit bounds; verified across all 5 finite maps × 4 track levels in `tests/maps.test.ts`. |
| Moving obstacles, pop-up spikes, flip zones & clean pad/orb placement | **Completed and verified** | Blocked `popSpikes`/`flipZone` columns from `placePads`/`placeOrbs`; verified zero overlaps across generated tracks in `tests/maps.test.ts`. |
| Endless chunk recycling, memory management & online remote checkpoint tracking | **Completed and verified** | Verified `recycleChunks()`, `liveChunks()`, `warned` pruning, `speedMax` alignment, and remote `lastCheckpoint` progression in `tests/maps.test.ts`. |
| Canvas 2D surface texture seam continuity, mover viewport culling & floater hazard trim | **Completed and verified** | Fixed `render.ts` (`drawSolid`, `drawTexture`, `drawLevel`); verified compilation and headless test execution. |

---

## 2. Files Inspected, Created, and Modified

### Files Inspected
- `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `README.md`
- `server/index.mjs`, `server/server.test.mjs`, `server/README.md`, `server/public/manifest.webmanifest`, `server/public/sw.js`
- `src/248Qb35YXFVnUtBMXK6ZF5.prototype/index.tsx`, `index.css`, `__mp-prototype-entry.tsx`, `components/RotatePrompt.tsx`, `metadata.json`
- All 9 screens in `src/*.frame/` and subcomponents (`MobileMenu.tsx`, `SettingsPanel.tsx`, `ServerSettings.tsx`, `RaceProgress.tsx`, `StartSequence.tsx`, `FinalStandings.tsx`)
- `src/shared/game/` (`ai.ts`, `audio.ts`, `constants.ts`, `cup.ts`, `data.ts`, `install.ts`, `level.ts`, `offline.ts`, `physics.ts`, `profile.ts`, `race.ts`, `RaceView.tsx`, `render.ts`, `rng.ts`, `settings.ts`, `sprites.ts`)
- `src/shared/net/` (`protocol.ts`, `room.ts`, `servers.ts`), `src/shared/ui/format.ts`, and `src/shared/assets/`

### Files Created
- `vitest.config.ts`
- `tests/gameplay.test.ts`
- `tests/ai.test.ts`
- `tests/maps.test.ts`
- `tests/protocol.test.ts`
- `tests/ui.test.tsx`
- `server/public/icon-192.png`, `server/public/icon-512.png`, `server/public/icon-maskable-512.png`, `server/public/apple-touch-icon.png`
- `GAME_DESIGN.md`, `ARCHITECTURE.md`, `DEVELOPMENT_ROADMAP.md`, `CHANGELOG.md`, `PHASE_STATUS.md`

### Files Modified
- `package.json`, `tsconfig.json`, `index.html`, `README.md`
- `server/index.mjs`, `server/server.test.mjs`, `server/public/manifest.webmanifest`, `server/public/sw.js`
- `src/shared/game/install.ts`, `src/shared/game/physics.ts`, `src/shared/game/race.ts`, `src/shared/game/RaceView.tsx`, `src/shared/game/level.ts`, `src/shared/game/render.ts`, `src/shared/game/sprites.ts`, `src/shared/ui/format.ts`
- `src/shared/net/protocol.ts`, `src/shared/net/room.ts`
- `src/248Qb35YXFVnUtBMXK6ZF5.prototype/index.tsx`, `src/248Qb35YXFVnUtBMXK6ZF5.prototype/__mp-prototype-entry.tsx`, `src/248Qb35YXFVnUtBMXK6ZF5.prototype/components/RotatePrompt.tsx`
- `src/7oiHAK4smAZ82eoLySKJzi.frame/index.tsx`, `src/8PxSgDhfnLQN2eJAP1djZ4.frame/index.tsx`, `src/8PxSgDhfnLQN2eJAP1djZ4.frame/components/MobileMenu.tsx`, `src/8PxSgDhfnLQN2eJAP1djZ4.frame/components/SettingsPanel.tsx`, `src/fAnowYyn841YNq6YdqGhe4.frame/index.tsx`, `src/gvegPnBQDsP92ziUnbifNs.frame/index.tsx`, `src/jEQySVLXuJDpBhX3W8WPaX.frame/index.tsx`, `src/mseL9tz4HyKfns3EstwMha.frame/index.tsx`, `src/mseL9tz4HyKfns3EstwMha.frame/components/RaceProgress.tsx`, `src/wMYvKLCWHERmuowtWjjiNf.frame/index.tsx`

---

## 3. Bugs Identified and Resolved

1. **Build & PWA / Server Bugs:**
   - Fixed `tsconfig.json` (`src/vite-env.d.ts`), Tailwind v4 `@custom-variant upright` block syntax, and Vite 8 Rolldown `codeSplitting` configuration.
   - Fixed `injectServerConfig` `$&` string-replacement corruption and added `<` escaping (`\u003c`); added PNG PWA icons, `apple-touch-icon` meta tag, `image/png` serving, `/peerjs` SW cache bypass, clean WebSocket shutdown on `stop()`, dynamic manifest `start_url` scope cleanup, and `isStandalone()` fullscreen accuracy.
2. **UI & Navigation Bugs:**
   - Stopped `RotatePrompt` pointer events from bleeding into `Title`/`Loading` `window` listeners.
   - Fixed standalone `/frames/:id` glob paths in `__mp-prototype-entry.tsx`.
   - Highlighted `Insane` track in `bg-danger` on `MultiplayerLobby`; adjusted 7-item `OUTFITS` grid to 4/7 columns.
   - Gated `Results` personal best writes behind `live`, split PB storage keys by `${length}.${track}.${style}`, enabled desktop left-pane scroll, and animated cup champion sprite.
   - Eliminated `RaceProgress` vs HUD overlap at `640–960px`, added safe-area HUD insets, preserved `dailySeed()` on Daily Run restart, forced `arcade` style on `startTutorial()`, and guarded `RaceView` keyboard/pointer handlers when `paused` or `menuOpen`.
3. **Gameplay, Physics & Protocol Bugs:**
   - Fixed `stepBody` ground-contact loss on oscillating moving platforms (`3.5px` downward/upward probe).
   - Fixed `limitedLives` & `onDeath` order so `endless` and `elimination` eliminate on first wipeout.
   - Updated `applyRemote` checkpoint advancement for online Endless recycling, cleared queued AI decisions on `knockUp`, added `moverY` + active `spikeCycle` support in `closeCall`, added `finishTime` sorting in `HudRacer`/`standingsOf`, offset remote emote bubbles above player name tags, blocked `bot-` guest peer IDs in `room.ts`, aligned `raceRules` Endless speed base (`290 * track.speed`), and allowed multi-target `quake` bursts in `Referee.checkKnock`.
4. **Maps, Procedural Generation & Rendering Bugs:**
   - Fixed `geoAt` frontier cache poisoning before chunk `i+1` exists.
   - Fixed `island`/`spikedIsland` skipped column `i + w`, Easy track `'hang'` mirroring leak, final-column step cutoff, `placePads`/`placeOrbs` overlap on `popSpikes`/`flipZone`, `difficultyCurve` phantom peak on finish chunk, and Endless `speedMax` scaling (`TRACKS[track].speed`).
   - Added vertical track-corridor bounds check on `search()` completion and `SPRINT_CHECK` verification on timed `proveSeam` checks; pruned stale `warned` indices during `recycle()`.
   - Fixed `render.ts` floater/mover trim consistency, chunk seam texture continuity, and mover viewport culling.

---

## 4. Commands Executed & Actual Test Results

| Command | Outcome | Actual Output Summary |
| --- | --- | --- |
| `npm run typecheck` (`tsc --noEmit`) | **PASS** (Exit 0) | 0 TypeScript errors across `src/`, `tests/`, `vite.config.ts`, `vitest.config.ts`. |
| `npx vitest run` (via `npm test`) | **PASS** (Exit 0) | **5 test files passed, 30 / 30 tests passed**: `gameplay.test.ts` (9), `ai.test.ts` (4), `maps.test.ts` (4), `protocol.test.ts` (4), `ui.test.tsx` (9). |
| `node --test server/server.test.mjs` (via `npm test`) | **PASS** (Exit 0) | **9 / 9 server tests passed**: config injection (`$&` + `\u003c`), PNG icons, LAN IPv4 discovery, `/health`, `/` HTML injection, `/sw.js` & manifest MIME, 404 static handling, PeerJS `/peerjs` HTTP ID + WebSocket OFFER/ID-TAKEN relay. |
| `npm run build` (`vite build`) | **PASS** (Exit 0) | 2,190 modules transformed cleanly in `3.90s`; fresh `dist/` chunks and `.webp`/`.jpg` assets emitted cleanly. |
| Live Browser & Server Verification (`http://localhost:5175` + `http://127.0.0.1:9000/health`) | **PASS** (Exit 0) | Verified live DOM, screenshots, and responsive viewports (`976x420`, `700x560`, `360x540`) across `MainMenu`, `SettingsPanel`, `MobileMenu`, `RotatePrompt`, `RaceSetup`, `MultiplayerLobby`, and Tutorial `Race`. |
| `ReadLints` (`src`, `tests`, `server`, `vitest.config.ts`) | **PASS** | `No linter errors found.` |

---

## 5. Remaining Issues & Blockers

1. **Physical Mobile Device Testing (Blocked by unavailable devices):** Touch ergonomics, `navigator.vibrate`, physical orientation lock, and standalone PWA installation on iOS Safari / Android Chrome have not been tested on physical mobile hardware.
2. **Multi-Device Browser WebRTC Field Testing (Blocked by unavailable devices):** While `server.test.mjs` verified WebSocket signalling relay and `protocol.test.ts` verified `Referee`/clock sync, live two-browser WebRTC peer connection across remote NAT/TURN or physical Wi-Fi LAN devices remains untested end-to-end.

---

## 6. Readiness for Phase 5

- **Verdict:** **Ready for Phase 5.** All Phases 1–4 modules, documentation, build tooling, server/PWA setup, core gameplay, 4-tier predictive AI, all 6 procedural maps, and regression test suites are verified and passing with zero TypeScript, build, test, or linter failures. Phase 5 has since been implemented; see Section 7 below.

---

# Phase 5 — Production Multiplayer Networking

**Date:** December 3, 2026  
**Status:** **Implemented and verified by automated tests plus a single-machine live browser session. Physical-device verification is still pending** (see the checklist in 7.4).

## 7. Phase 5 Report

### 7.1 What was built

| Area | Classification | Evidence |
| --- | --- | --- |
| `/ws` WebSocket room relay (`server/rooms.mjs`, wired in `server/index.mjs`): 5-char codes, 8-runner cap, host-only broadcast, server-stamped guest sender, race lock with 25 s token rejoin, immediate `host-closed`, 15 s heartbeat, 64 KB cap, malformed-JSON handling, idle-room reaper | **Completed and verified** | 10 relay tests in `server/server.test.mjs`, including full room, busy lock, reconnect, host disconnect, oversized frame (close 1009), idle reaping, and `/ws` + `/peerjs` upgrades on one port. |
| `/api/ice` ephemeral coturn credentials (HMAC-SHA1, `use-auth-secret`), `/health` diagnostics (`wsPath`, `wsClients`, `rooms`, `lanAddresses`, `iceAvailable`) | **Completed and verified** | `mintTurnCredentials` and `/api/ice` tests (unique per request, TTL clamp, secret never in JSON, `/health` or injected HTML). Injected HTML no longer carries any TURN credential. |
| Dual transports (`WsRelayTransport`, `PeerTransport`) behind `RoomTransport`; LAN with a server uses the relay, Internet uses PeerJS with STUN plus fetched TURN | **Completed and verified** | `tests/net-room.test.ts` (mock transport hub), live browser session over the real relay. |
| Protocol v3 (`input`, `snapshot`, `host-closed`, `InputGuard`, `qualityForPing`) | **Completed and verified** | 9 new tests in `tests/protocol.test.ts`. |
| Host-authoritative input-based simulation for up to 8 racers (humans + bots), guest prediction, rollback/replay reconciliation, remote interpolation, wall-clock visual timers | **Completed and verified** | `tests/net-sync.test.ts` (8-racer determinism, input acks, latency convergence, forced divergence rollback, silent replay, unacked-input retention, interpolation). |
| UI telemetry: ping/quality badges, LAN/relay notices, "Check server" button, reconnecting banner, host-closed handling on Race/Results, TURN guidance | **Completed and verified** | Typecheck, JSDOM suite, and the live lobby session (`LAN room · server relay`, `5 ms · Good`). |
| Docs: Windows Firewall (PowerShell + GUI), HTTP/HTTPS/PWA notes, coturn setup, env/CLI reference | **Completed** | `server/README.md`, `README.md`, `ARCHITECTURE.md`, `DEVELOPMENT_ROADMAP.md`, `GAME_DESIGN.md`, `CHANGELOG.md`. |
| Real phones, Android/iOS browsers, mobile hotspot, cross-internet NAT/TURN | **Blocked by unavailable tools or devices** | Not run. See the checklist in 7.4. |

### 7.2 Design notes and deviations

- Guest inputs are tagged `tick + 1`; the host applies queued inputs whose tick is at or before its current tick, so a late input is applied on arrival rather than dropped. The guest replays unacknowledged inputs on top of the authoritative state after a divergence (more than 1.5 px, or any flag mismatch).
- `InputGuard` tick window is `[hostTick - 24, hostTick + 10]` (wider than the plan's nominal window) so a guest on a slow link is still accepted; sequence monotonicity and a 28/s rate cap remain strict.
- The `/ws` relay is the recommended LAN path: it needs no ICE, STUN, TURN or WebRTC. PeerJS stays for Internet rooms and as the fallback when no server is configured.
- A rollback bug found while writing tests was fixed: after an equal-tick snapshot, unacknowledged inputs are now re-applied instead of dropped, `lastSwitchTick` is reset before replay, and finish/elimination order is de-duplicated across replays.
- The legacy `state`/`knock` messages and `applyRemote` still exist for compatibility but are no longer on the host's hot path; `tests/maps.test.ts` was adjusted to place the guest runner directly because the host now simulates every human.
- The service worker bypasses `/ws` and `/api/`.

### 7.3 Commands executed and actual results

| Command | Outcome | Actual output summary |
| --- | --- | --- |
| `npm run typecheck` | **PASS** | `tsc --noEmit` exit 0. |
| `npm run build` | **PASS** | `vite build` exit 0 (`built in 1.24s`). |
| `npm test` (`vitest run` then `node --test server/server.test.mjs`) | **PASS** | **7 Vitest files, 55 / 55 tests**: gameplay 9, ai 4, maps 4, protocol 13, net-sync 7, net-room 9, ui 9. **22 / 22 node server tests.** |
| `ReadLints` (`src`, `tests`, `server`) | **PASS** | No linter errors found. |
| Live browser session (server on `:9123`, host in the Cursor browser, guest in a same-origin iframe, both over the `/ws` relay) | **PASS with caveats** | "Check server" reported the LAN address; host created a LAN room (`LAN room · server relay`); guest joined; both lobbies showed 2 / 8 with `5 ms · Good`; guest readied; host started; both race clocks matched (`00:07.68` on both, later `00:11.31` on both); host HUD showed the guest `−21 m` while the guest showed the host `+21 m`, and the guest's elimination (`OUT`) appeared on both sides; results screen appeared, Back to Room and a second race worked. |

Caveats on the live session: both "devices" ran in one browser on one machine, so latency was about 0 to 5 ms and nothing exercised a real Wi-Fi link. Trusted key presses from outside my scripts reached the host page during the run (someone or something else was interacting with the visible browser), so I did not use the live run to judge input-to-host fidelity; that is covered by the deterministic tests instead.

### 7.4 Manual Physical-Device Verification Checklist (PENDING: not yet run)

Run `npm start` on a Windows PC, allow TCP 9000 on **Private** networks (see `server/README.md`), then for each row confirm the boxes. Nothing below has been verified on real hardware yet.

| # | Scenario | Setup | Pass criteria | Result |
| --- | --- | --- | --- | --- |
| 1 | Laptop to Android, same Wi-Fi | PC hosts LAN room, Android Chrome opens `http://<pc-ip>:9000` | Joins by code; ping badge shows; race clocks match; both runners move smoothly; flips register within about a tick | PENDING |
| 2 | Android to Android, same Wi-Fi | Android A hosts (open PC server URL), Android B joins | Same as row 1; host is a phone | PENDING |
| 3 | iPhone to PC, same Wi-Fi | iPhone Safari opens the LAN URL | Joins; touch flip works; no mixed-content or WebSocket errors | PENDING |
| 4 | Mobile hotspot, no internet | PC and phones join a phone hotspot with mobile data off | LAN room works through `/ws` with zero internet | PENDING |
| 5 | AP isolation check | Join a guest/hotel Wi-Fi with client isolation | Clear "Could not reach" message; works again on a hotspot | PENDING |
| 6 | 8 players | 8 browsers/devices join one room, 0 bots then bots up to the cap | 8 / 8 runners; ninth device gets "room is full"; no stalls; snapshots stay smooth | PENDING |
| 7 | Mid-race drop and rejoin | Turn a phone's Wi-Fi off for about 5 seconds during a race | Host shows the runner away; guest shows reconnecting, then resumes as the same runner | PENDING |
| 8 | Host disconnect | Close the host tab or lock the host phone mid-lobby and mid-race | Guests are told right away and return to a clear error | PENDING |
| 9 | Internet, different networks | Two devices on different NATs, Internet mode, TURN unset | Direct WebRTC connects on friendly NATs | PENDING |
| 10 | Internet with TURN | Strict NAT or carrier network, coturn configured (`TURN_SECRET`, `TURN_URLS`) | `/api/ice` returns a TURN entry; connection succeeds via relay | PENDING |
| 11 | HTTPS / PWA | Serve over HTTPS (proxy or `--ssl-*`), install the PWA on Android and iOS | `wss://` relay works; install and landscape lock behave | PENDING |
| 12 | Poor link telemetry | Walk away from the router | Quality badge goes fair then poor; "weak connection" chip appears on the race screen | PENDING |

### 7.5 Remaining limitations

1. **No physical-device, hotspot or cross-NAT/TURN testing** (checklist above). Treat Phase 5 as feature-complete but field-unverified.
2. The relay and host simulation run at one authority: if the host's device is slow or sleeps, everyone is affected. Host migration is out of scope.
3. `server/index.mjs` runs one relay process; there is no clustering or persistence of rooms across restarts.
4. HTTP LAN pages cannot install as a PWA or cache offline (browser secure-context rule); use HTTPS for that.

---

# Phase 5A — Multiplayer Validation Before Flutter Migration

**Date:** December 4, 2026  
**Status:** **Validated and checkpointed for Phase 5B (Flutter & Flame Migration).** All automated networking, simulation, and server tests plus production build pass with zero errors. Physical multi-device Wi-Fi/hotspot verification remains pending hardware access.

## 8. Phase 5A Validation Matrix

| # | Requirement | Status | Verification Evidence |
| --- | --- | --- | --- |
| 1 | IP address-based LAN connections | **Verified (automated + code)** | `src/shared/net/servers.ts` (`isPrivateIp`, `withLanPort`, `detectLanServerAddress`, `serverWsUrl`) + `tests/servers.test.ts` (5/5) + `tests/net-room.test.ts` (refuses LAN with no IP instead of falling back to internet). |
| 2 | Wi-Fi multiplayer | **Verified in code/tests; physical Wi-Fi pending** | Supports `192.168.x.x`, `10.x.x.x`, `172.16–31.x.x` over `/ws` relay; `getLanAddresses()` prints private IPv4 interfaces first; live localhost browser session passed; real multi-device Wi-Fi run pending (see 7.4). |
| 3 | Mobile hotspot multiplayer | **Verified in code/tests; physical hotspot pending** | Recognizes Android (`192.168.43.1`) and iPhone (`172.20.10.1`) hotspot gateways, auto-appends `:9000`, and uses `/ws` with zero internet; real phone hotspot run pending (see 7.4). |
| 4 | Local server hosting | **Verified (automated + live)** | `server/index.mjs` (`npm start` / `npm run server`) serves static `dist/`, `/ws`, `/peerjs`, `/api/ice`, and `/health` on `0.0.0.0:9000`; `server/server.test.mjs` (22/22). |
| 5 | Room creation and joining | **Verified (automated + live)** | 5-character normalized room codes, `create`/`join` over `/ws`, `not-found`/`full`/`busy` errors verified in `server/server.test.mjs`, `tests/net-room.test.ts`, and live browser session. |
| 6 | Host IP address and port | **Verified (automated + code)** | `DEFAULT_LAN_PORT = 9000`, bare IP auto-normalized to `IP:9000`, custom ports preserved (`--port`), LAN invite links built on host IP (never `localhost`), surfaced in Multiplayer LAN panel & `ServerSettings`. |
| 7 | Player-ready system | **Verified (automated + live)** | `setReady`, `allReady`, host Start gate (`members.length >= 2 && allReady`), verified in `tests/net-room.test.ts` and live 2-player session. |
| 8 | Shared map seeds | **Verified (automated + code)** | Host generates `seed = newMatchSeed()` in `startRace()`, broadcasts in `RaceStart`; all clients construct identical deterministic `Level` from `seed` (`tests/maps.test.ts`, `tests/net-sync.test.ts`, `src/248Qb35YXFVnUtBMXK6ZF5.prototype/index.tsx`). |
| 9 | Synchronized countdown | **Verified (automated + live)** | `clockOffset` RTT ping/pong sync (`syncClock`), `startAt = netNow() + 1500`, `racePhase(netNow(), startAt, lineupTime)` drives lineup/3-light countdown and race clock (`tests/protocol.test.ts`, live session clocks matched to the hundredth). |
| 10 | Player movement synchronization | **Verified (automated + live)** | Input-based protocol v3 (`InputMsg` → `SnapshotMsg` at 25 Hz + urgent events), guest prediction/rollback/replay, and remote interpolation (`INTERP_TICKS = 3`, `MAX_EXTRAP_TICKS = 9`) verified in `tests/net-sync.test.ts` (7/7). |
| 11 | Host-authoritative gameplay | **Verified (automated)** | Host simulates all humans & bots at 60 Hz (`predMode = false`), validates guest inputs via `InputGuard` (monotonic `seq`, tick window `[hostTick-24, hostTick+10]`, 28/s rate cap, strike limit 40), and server stamps `from` on guest relays (`tests/protocol.test.ts`, `tests/net-sync.test.ts`, `tests/net-room.test.ts`, `server/server.test.mjs`). |
| 12 | Race progress tracking | **Verified (automated + live)** | `RaceProgress` HUD and `race.ranking()` / `progressOf()` update from authoritative/reconciled racer positions (`tests/ui.test.tsx`, live session showed matching `+21 m` / `−21 m` gaps). |
| 13 | Race results | **Verified (automated + live)** | Host sets `snap.over = true` and broadcasts immediately via `importantSig()`; guests set `over = true`, compute `standings()`, display Results screen, host calls `markRaceOver()` unlocking the room, and rematch voting works (`tests/net-sync.test.ts`, `tests/ui.test.tsx`, live session). |
| 14 | Connection loss and reconnection | **Verified (automated)** | Mid-race transient drop holds seat (25 s server grace / 20 s host grace), guest auto-reconnects with rejoin token keeping same `selfId` and race state; host disconnect sends immediate `host-closed` returning guests to lobby with error (`server/server.test.mjs`, `tests/net-room.test.ts`). |
| 15 | Support for up to eight racers | **Verified (automated)** | `MAX_RUNNERS = 8` enforced in both `server/rooms.mjs` (host + 7 guests, 9th receives `full`) and `room.ts` (bots clamped to `8 - members.length`), plus 8-racer deterministic simulation in `tests/net-sync.test.ts`. |
| 16 | Internet-free LAN operation | **Verified (automated + code)** | LAN transport uses `WsRelayTransport` to host IP only — zero calls to PeerJS public broker, STUN, or `/api/ice`. Note: React CSS has a Google Fonts `@import` that gracefully falls back to system fonts offline (irrelevant after Flutter migration). |

---

## 9. Reusable Components for Phase 5B (Flutter & Flame Migration)

### 9.1 Reuse As-Is (Keep Running Unchanged)
- **`server/index.mjs`** — Node HTTP/HTTPS server, `/ws` room relay upgrade routing, `/health` diagnostics, `/api/ice` ephemeral TURN credential minting, LAN IPv4 discovery.
- **`server/rooms.mjs`** — Complete WebSocket room relay (5-char codes, 8-runner cap, anti-spoof `from` stamping, race lock, 25 s token grace reconnect, immediate `host-closed`, 15 s heartbeat, 64 KB cap, idle reaper). Flutter clients can connect directly to `ws://<host-ip>:9000/ws` using Dart's `WebSocket` / `web_socket_channel`.
- **`server/server.test.mjs`** — 22 automated server & relay tests remain valid for Flutter clients.
- **Wire Protocol v3 JSON Schema** — All message envelopes (`create`, `join`, `relay`, `host-close`, `room-state`, `ws-ping`) and game payloads (`hello`, `welcome`, `profile`, `ready`, `roster`, `start`, `input`, `snapshot`, `host-closed`, `ping`, `pong`, `rematch`, `full`, `busy`, `left`) are plain JSON and language-agnostic.
- **Game Assets (`src/shared/assets/`)** — 8 character sprite atlases, 8 portraits (`.webp`), and 7 map backdrops (`.jpg`) can be copied directly into Flutter's `assets/` bundle.

### 9.2 Port 1:1 from TypeScript to Dart (Pure Logic, Zero React/DOM Dependencies)
- **`src/shared/net/protocol.ts`** → Dart protocol models, strict `parseMsg`, `InputGuard`, `qualityForPing`, `clockOffset`, `racePhase`.
- **`src/shared/net/transport.ts`** → Dart `RoomTransport` interface + `WsRelayTransport` over `dart:io` `WebSocket` (or `web_socket_channel`).
- **`src/shared/net/servers.ts`** → Dart `isPrivateIp`, `withLanPort`, `DEFAULT_LAN_PORT = 9000`, `serverWsUrl`, `checkServerHealth`.
- **`src/shared/net/room.ts`** → Dart room controller (state machine, host/guest lifecycle, grace reconnect, clock sync, input/snapshot queues; replace React `useSyncExternalStore` with ChangeNotifier/Riverpod/Stream).
- **`src/shared/game/` (`constants.ts`, `rng.ts`, `data.ts`, `physics.ts`, `level.ts`, `ai.ts`, `race.ts`, `cup.ts`)** → Pure deterministic 60 Hz simulation, BFS track generator, predictive AI, and prediction/reconciliation/interpolation engine.

### 9.3 Replace in Flutter & Flame (Do Not Carry Over)
- React UI frames (`src/*.frame/`), prototype router (`src/248Qb35YXFVnUtBMXK6ZF5.prototype/`), Tailwind CSS, Framer Motion.
- Canvas 2D renderer (`render.ts`, `RaceView.tsx`) → Flame `FlameGame` + sprite/parallax/particle components.
- Web Audio (`audio.ts`) → `flame_audio` / `audioplayers`.
- Browser PWA helpers (`install.ts`, `offline.ts`, `sw.js`) → native Flutter builds.
- `PeerTransport` (PeerJS is JS-only) → Flutter LAN uses `/ws` natively; Internet play in Flutter can either use a hosted `wss://` `/ws` relay or `flutter_webrtc` against `/peerjs` + `/api/ice`.

---

## 10. Phase 5A Verification Run & Git Checkpoint

| Command | Outcome | Actual Output |
| --- | --- | --- |
| `npm run typecheck` | **PASS** | `tsc --noEmit` exit 0. |
| `npm run build` | **PASS** | `vite build` exit 0 (`2191 modules transformed`, `built in 1.98s`). |
| `npx vitest run tests/protocol.test.ts tests/net-sync.test.ts tests/net-room.test.ts tests/servers.test.ts` | **PASS** | **4 files, 35 / 35 networking tests passed**: `protocol.test.ts` (13), `net-sync.test.ts` (7), `net-room.test.ts` (10), `servers.test.ts` (5). |
| `node --test server/server.test.mjs` | **PASS** | **22 / 22 server & `/ws` relay tests passed.** |
| Full `npm test` (previous turn, no code changes since) | **PASS** | **8 Vitest files, 61 / 61 tests + 22 / 22 server tests.** |
| `ReadLints` | **PASS** | No linter errors found. |
| Git Checkpoint | **CREATED** | Local Git repository initialized with baseline commit and tag `phase-5a-pre-flutter-checkpoint` (excluding `node_modules/`, `dist/`, `.vitest/`). |

### Remaining Limitations Before / During Phase 5B
1. **Physical-device Wi-Fi & mobile hotspot tests** (Section 7.4) remain pending real hardware.
2. **Host authority & single-process relay:** No host migration or multi-node relay clustering (acceptable for LAN/hotspot play).
3. **Phase 5B not started:** Repository is clean and checkpointed; ready to begin Flutter and Flame migration upon explicit approval.