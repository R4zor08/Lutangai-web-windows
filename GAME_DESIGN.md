# LUTANGAI — Game Design Document

**Tagline:** *Flip. Run. Survive. Win.*

## 1. Core Loop & Controls

- **Automatic Running:** Every runner advances continuously rightwards at the track's base pace (`speedBase` + endless acceleration + modifiers in Arcade).
- **Gravity Switching (`doSwitch`):** Runners flip gravity (`g = 1` floor ↔ `g = -1` ceiling) at any time while grounded, plus **one mid-air rescue switch** (`airSwitch`) that resets upon touching any floor, ceiling, floating bridge, or moving platform.
- **Controls:**
  - **Keyboard:** Built-in keys (`Space`, `ArrowUp`, `ArrowDown`, `W`, `S` to flip; `Shift` / `Right Arrow` / `D` to sprint; `E` / `F` / `Q` for skills; `1–4` for emotes) plus rebindable bindings persisted in `localStorage`.
  - **Pointer & Touch:** Tap/click canvas to flip gravity; dedicated mobile buttons for **Sprint** and **Skill** with left-handed layout toggle and optional haptic feedback (`navigator.vibrate`).
  - **Pause & Restart:** Pause overlay halts offline simulation (`running = false`), blocks gameplay input while open (`menuOpen`), and provides Resume, Restart (preserving Daily Run seed when `fixedSeed` is active), Setup, and Exit actions.

## 2. Play Styles

| Style | Behavior |
| --- | --- |
| **Arcade** (default) | Sprint meter (`0..1`), Overdrive (`1.4x` for 3s on full meter), Boost Pads, Slipstream drafting & Slingshot, Perfect-Flip speed boost & mid-sprint Chain extension, Shoulder Bumps (`stumble`), and Skill Orbs (`Uppercut` / `Quake`). |
| **Classic Gravity** | Pure gravity-switching race (`arcade === false`, `skillsOn === false`). Every runner moves at **exactly `1.0x` track speed** (`speedMult === 1`). Perfect flips still increment stats without granting speed bonuses. |

## 3. Game Modes & Rulesets

### Modes
- **Solo Race (`solo`):** Race against 0–7 AI opponents on any of the 5 finite maps with selectable rules, length (`Short 0.5x`, `Standard 1.0x`, `Long 1.5x`), track difficulty, and AI skill. Includes personal best ghosts.
- **Endless Run (`endless`):** Infinite progressive track on `ENDLESS RUN` with rising speed up to `Math.round(290 * TRACKS[track].speed)` and immediate sudden-death elimination on first wipeout.
- **Points Cup (`tournament`):** 4-race championship drawn from `RACE_MAPS` using `TOURNAMENT_POINTS = [10, 8, 6, 5, 4, 3, 2, 1]` plus `+1` clean-run bonus per zero-wipeout finish.
- **Practice (`practice`):** Solo practice with configurable speed (`0.5x–1.5x`), optional invincibility (`ignoreSpikes`), and unlimited respawns.
- **Tutorial (`tutorial`):** 12 structured lessons (from basic flips, gaps, spikes, and mid-air saves to boost pads, slipstream, sprint, and Uppercut) forced in Arcade mode with pacing rival Bolt.
- **Daily Run:** Shared daily date seed, deterministic map, personal best tracking, and daily challenge condition (`clean`, `perfect`, `podium`, `win`, `flawless`).
- **Online Multiplayer (`online`):** 2–8 human/AI racers, host-authoritative, over a server WebSocket relay (offline LAN) or PeerJS WebRTC (Internet), synchronized starting sequence, live emotes, and rematch voting.

### Rulesets
- **Classic (`classic`):** First across `finishX` wins; wipeouts respawn at the last checkpoint (`LIVES = 3` lives in standard modes).
- **Elimination (`elimination`):** Sudden-death — knocked out immediately on first wipeout.
- **Knockout (`knockout`):** Every `KNOCK_EVERY = 20` seconds, the active runner in last place is eliminated until one survivor or finishers remain.
- **Chase (`chase`):** A pursuing hazard wall (`chaseX`) advances behind the pack; falling behind eliminates the runner.

## 4. Official Characters (8 Runners)

Every runner shares an identical `12 × 18` logical hitbox and identical physics. Characters differ visually (128×128 9-frame sprite sheets, portraits, trails, switch bursts, outfits, and slot-0 taunts):

| ID | Name | Theme Color | Element / Identity | Slot-0 Taunt |
| --- | --- | --- | --- | --- |
| `ember` | EMBER | `#E8433F` | Fire | `Too hot!` |
| `dash` | DASH | `#2F7BF0` | Wind & speed | `Too slow!` |
| `leaf` | LEAF | `#4DBA3A` | Nature | `Grow up!` |
| `spark` | SPARK | `#F5B91C` | Electricity | `Shocking!` |
| `mist` | MIST | `#9A62EA` | Mist | `Poof!` |
| `rush` | RUSH | `#F57A1F` | Momentum | `Keep up!` |
| `pixie` | PIXIE | `#F45AAE` | Stars & hearts | `Cute try!` |
| `wave` | WAVE | `#22BFD0` | Water | `Wipeout!` |

Cosmetic outfits (`Classic`, `Shadow`, `Neon`, `Gold`, `Ruby`, `Prism`, `Champion`) unlock via lifetime milestones in `profile.ts`.

## 5. Official Maps & Track Tiers

| # | ID | Name | Map Tier | Chunks | Base Speed | Material / Visual Theme |
| --- | --- | --- | --- | --- | --- | --- |
| 01 | `first-run` | FIRST RUN | Easy | 20 | 150 | Concrete (`first-run.jpg`) |
| 02 | `the-crossing` | THE CROSSING | Normal | 25 | 162 | Rust (`crossing.jpg`) |
| 03 | `split-passage` | SPLIT PASSAGE | Normal | 30 | 172 | Stone (`split.jpg`) |
| 04 | `broken-grounds` | BROKEN GROUNDS | Hard | 35 | 182 | Ruins (`broken.jpg`) |
| 05 | `final-stretch` | FINAL STRETCH | Expert | 40 | 196 | Steel (`final.jpg`) |
| 06 | `endless-run` | ENDLESS RUN | Progressive | Infinite | 150 → 290+ | Violet (`endless.jpg`) |

Independent **Track Difficulty Tiers** (`Easy`, `Normal`, `Hard`, `Insane`) tune obstacle density, speed multiplier (`0.94x` to `1.15x`), obstacle unlock/extras (introducing pop-up spikes, moving platforms, spike walls, and flip zones), and checkpoint spacing (`every 1` vs `every 2` sections on `Insane`).

## 6. Predictive AI System

Supports **1 to 7 AI opponents** across four difficulty profiles (`easy`, `normal`, `hard`, `expert`):
- Uses `rollout()` over real `stepBody()` + `geoAt()` physics to evaluate surviving with vs without flipping.
- Differentiates skill via think cadence (`0.14s` → `0.05s`), reaction latency (`[0.15, 0.28]` → `[0.04, 0.08]`), look-ahead horizon (`0.7s` → `1.25s`), search depth (`1` → `2`), miss hesitation, unforced slips, and pre-switch re-confirmation (`0.3` → `1.0`).
- Shares a per-step `AI_STEP_BUDGET = 6000` simulation budget so 7 Expert AI opponents never stall frame timing.
- Automatically escalates cautiousness if stuck repeatedly at the same checkpoint (`stuck >= 2`) and resets at the next checkpoint.

## 7. HUD & Race Progress Tracker

- **Start Sequence:** Synchronized lineup grid → 3 red countdown lights (`3 · 2 · 1`) → green `GO!`.
- **Top HUD Cluster:** Position badge (`1st/6`), race timer / distance, life hearts / rule alerts (Knockout timer / Chase gap), Sprint meter & Skill slot.
- **Race Progress Tracker (`RaceProgress.tsx`):** Bottom bar displaying start line, checkered finish flag, final-tenth sprint zone, and real-time color-coded runner dots with rank numbers, lane stacking for overlaps, gold `YOU` highlight, dimmed wipeout state, and eliminated `×` markers.
