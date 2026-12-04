# LUTANGAI — Development Roadmap

## Phase 1 — Project Foundation & Tooling *(Completed & Verified)*
- Preserve Magic Patterns React 18 / TypeScript / Tailwind v4 / Framer Motion / Vite 8 architecture and `npm` lockfile.
- Configure strict TypeScript (`tsconfig.json`, `vite-env.d.ts`), Tailwind v4 custom media variants (`@custom-variant upright`), and Vite Rolldown manual chunk splitting.
- Configure PWA metadata (`viewport-fit=cover`, manifest, SVG + PNG icons, Apple touch icon, service worker bypass paths) and self-hosted Express + PeerJS LAN/online server.
- Maintain complete project documentation (`README.md`, `GAME_DESIGN.md`, `ARCHITECTURE.md`, `DEVELOPMENT_ROADMAP.md`, `CHANGELOG.md`, `PHASE_STATUS.md`).

## Phase 2 — UI/UX & Visual Assets *(Completed & Verified)*
- Implement and verify all 9 core screens (`Title`, `Loading`, `MainMenu`, `RaceSetup`, `MultiplayerLobby`, `Race`, `Results`, `Leaderboards`, `Credits`) and standalone `/frames/:id` routes.
- Preserve original chibi runner sprite sheets (8 characters × 9 poses + portraits) and 7 local map/menu backdrops.
- Ensure responsive desktop + landscape mobile (`short` variant) + upright rotate prompt (`RotatePrompt`) layouts without HUD overlap or pointer bleed-through.
- Render animated starting gate / 3-light countdown (`StartSequence`), live `RaceProgress` tracker, and match standings / cup tables (`FinalStandings`).

## Phase 3 — Core Gameplay & Predictive AI *(Completed & Verified)*
- Fixed 60 Hz simulation (`stepBody`) supporting automatic running, floor/ceiling gravity flipping, single mid-air rescue flip, moving platform stability, pop-up spikes, flip zones, checkpoints, 3-life respawning, and elimination rulesets.
- Support all playable modes (`solo`, `endless`, `tournament`, `practice`, `tutorial`, `daily`, `online`) and preserve **Classic Gravity Race** speed purity.
- Implement 4 predictive AI difficulty levels (`easy`, `normal`, `hard`, `expert`) supporting 1–7 distinct AI opponents with shared step budget and stuck recovery.
- Implement PeerJS/WebRTC room management, host `Referee`, clock synchronization, and input gating during pause/end modals.

## Phase 4 — Maps & Procedural Generation *(Completed & Verified)*
- Implement all 6 official maps (`First Run`, `The Crossing`, `Split Passage`, `Broken Grounds`, `Final Stretch`, `Endless Run`) and 4 track difficulty tiers (`Easy`, `Normal`, `Hard`, `Insane`).
- Ensure deterministic seed generation, BFS chunk & seam solvability proving, clean obstacle/pad/orb placement, seamless chunk transitions & textures, and Endless chunk recycling/memory bounds.
- Verify behavior across Vitest + Node regression test suites.

## Phase 5 — Production Multiplayer Networking *(Implemented; Physical-Device Verification Pending)*
- `/ws` WebSocket room relay on the Node server for LAN play without internet, STUN, TURN or WebRTC; PeerJS/WebRTC retained for Internet rooms.
- `/api/ice` ephemeral coturn credentials (permanent TURN secrets never reach clients); `/health` diagnostics; Windows Firewall, HTTPS and coturn guides in `server/README.md`.
- Protocol v3: input-based host-authoritative simulation for up to 8 racers (humans + bots), guest prediction/reconciliation, remote interpolation, ping/quality telemetry, host-disconnect recovery.
- Automated coverage: relay, protocol, prediction/reconciliation and room lifecycle. Real phones, hotspots and cross-NAT/TURN tests are queued in the checklist in `PHASE_STATUS.md`.