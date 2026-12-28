# Havenlite (Miasma Hold) — Task Breakdown

> **Source of Truth:** [`GAME_DESIGN.md`](./GAME_DESIGN.md)  
> **Execution Style:** Solo developer + AI coding assistants (PR-sized, self-contained tasks)

---

## Difficulty Legend

| Tag | Scope & Calibration |
| --- | --- |
| **Easy** | Isolated data definitions, UI components, configuration, or straightforward helper modules. Low risk, minimal cross-system coupling. Ideal for quick PRs or lighter AI passes. |
| **Medium** | Single-system game logic, state management, UI flows, or renderer features with clear interfaces and unit tests. |
| **Hard** | Core simulation engines, procedural generation, tactical AI, isometric pixel-art rendering pipeline, or native Android/Capacitor packaging. |

## Milestone Overview

| Milestone | Focus | Easy | Medium | Hard | Total |
| --- | --- | :---: | :---: | :---: | :---: |
| **M0** | Project Scaffold, Tooling & CI | 3 | 1 | 0 | **4** |
| **M1** | Core Tactical Engine (100-AP Timeline, Grid, Combat) | 1 | 4 | 4 | **9** |
| **M2** | Isometric 2.5D Pixel-Art Renderer & Input | 2 | 3 | 2 | **7** |
| **M3** | Intro Mission, Difficulty Lock & Muster Flow | 2 | 3 | 0 | **5** |
| **M4** | Classless Skill Trees, Races, Gear & Loot | 3 | 4 | 1 | **8** |
| **M5** | Procedural Dungeon, Story Finale, Enemies & Bosses | 2 | 4 | 3 | **9** |
| **M6** | Village Hub, 8 Buildings, Retirement & Miasma Raids | 2 | 4 | 1 | **7** |
| **M7** | Saves, Audio, Android (Capacitor) & Release Polish | 2 | 3 | 2 | **7** |
| **Total** | | **17** | **26** | **13** | **56** |

---

## Milestone 0: Project Scaffold, Tooling & CI

- [x] **T0.1 `[Easy]` Initialize Vite + TypeScript Project**
  - **Deps:** None
  - **Description:** Scaffold `package.json`, `tsconfig.json` (strict mode), `vite.config.ts`, and `src/` folder layout per Section 10 of `GAME_DESIGN.md`. Keep `index.html` prototype archived under `prototype/index.html` for reference.
  - **Acceptance Criteria:** `npm run dev` and `npm run build` succeed cleanly with zero TypeScript errors.

- [x] **T0.2 `[Easy]` Configure Linting, Formatting & Unit Test Runner**
  - **Deps:** `T0.1`
  - **Description:** Set up Vitest (for pure `src/core/` logic tests), ESLint, and Prettier with npm scripts (`test`, `lint`, `typecheck`).
  - **Acceptance Criteria:** `npm test`, `npm run lint`, and `npm run typecheck` run and pass on a sample unit test.

- [x] **T0.3 `[Easy]` GitHub Actions CI Workflow**
  - **Deps:** `T0.2`
  - **Description:** Add `.github/workflows/ci.yml` to run typecheck, lint, unit tests, and production Vite build on every push and PR to `main`.
  - **Acceptance Criteria:** Workflow file passes validation and runs green on GitHub.

- [x] **T0.4 `[Medium]` Core Domain Types & Shared Interfaces (`src/core/types.ts`)**
  - **Deps:** `T0.1`
  - **Description:** Define canonical TypeScript types for `GameMode` (`'story' | 'endless'`), `Difficulty`, `Unit`, `Hero`, `Enemy`, `Tile`, `MapState`, `TimelineEntry`, `EquipmentSlot` (Weapon/Armor/Trinket/Consumable), `SkillTree`, `VillageState`, `BuildingId`, `ExpeditionState`, and `SaveFile`.
  - **Acceptance Criteria:** All core modules can import from `src/core/types.ts` with strict typing and zero `any` leaks.

---

## Milestone 1: Core Tactical Engine (`src/core/`)

- [x] **T1.1 `[Easy]` Seeded PRNG Utility (`src/core/rng.ts`)**
  - **Deps:** `T0.1`
  - **Description:** Implement a deterministic seeded PRNG (e.g., Mulberry32) so procedural dungeons, loot rolls, and combat tests are reproducible and testable.
  - **Acceptance Criteria:** Unit tests confirm identical sequences from the same seed and state serialization for Ironman saves.

- [x] **T1.2 `[Medium]` Grid, Movement & A* Pathfinding (`src/core/grid.ts`)**
  - **Deps:** `T0.4`
  - **Description:** Implement grid bounds, walkability, movement cost per tile (scaled to 100-AP economy), A* pathfinding, and reachable-tile BFS within a given AP budget.
  - **Acceptance Criteria:** Unit tests cover obstacles, unit blocking, exact AP path costs, and unreachable targets.

- [x] **T1.3 `[Medium]` Line of Sight, Cover & Miasma Tiles (`src/core/los.ts`)**
  - **Deps:** `T1.2`
  - **Description:** Implement Bresenham/supercover LOS, directional half/full cover calculation between attacker and defender, and miasma tile hazard damage/debuff ticks.
  - **Acceptance Criteria:** Unit tests verify cover mitigation from all 4 cardinal directions, wall blocking, and miasma turn-end triggers.

- [x] **T1.4 `[Hard]` Fog of War & Vision System (`src/core/fog.ts`)**
  - **Deps:** `T1.3`
  - **Description:** Implement per-tile visibility states (`unseen`, `explored`, `visible`) computed from squad vision radii and LOS, dynamically updating on every step of movement.
  - **Acceptance Criteria:** Enemies and traps in `unseen`/`explored` tiles remain hidden; moving into LOS reveals rooms/corridors and can interrupt movement if a new enemy is spotted.

- [x] **T1.5 `[Hard]` 100-AP Timeline & Burst Engine (`src/core/timeline.ts`)**
  - **Deps:** `T0.4`
  - **Description:** Implement the Othercide-style 100-AP timeline: 100 max AP per turn, linear CT delay equal to AP spent (`CT += apSpent`), flat **`+35 CT` Burst penalty** when spending `>50 AP`, turn advancement, and a pure `previewTimelineAfterAction(state, apCost)` helper for UI ghost previews.
  - **Acceptance Criteria:** Unit tests verify turn ordering, tie-breaking, exact linear + `+35 CT` Burst math, and accurate ghost-preview projections without mutating state.

- [x] **T1.6 `[Hard]` Reaction / Overwatch Interrupt System (`src/core/reactions.ts`)**
  - **Deps:** `T1.4`, `T1.5`
  - **Description:** Implement Othercide-style Reaction/Overwatch stances that arm on a unit's turn, watch for trigger conditions (enemy enters range, enemy attacks ally, enemy moves), interrupt mid-action, resolve effect, and expire on the unit's next turn.
  - **Acceptance Criteria:** Unit tests verify movement interruption, attack interruption, AP/stance consumption, and clean expiry.

- [x] **T1.7 `[Medium]` Combat Action Resolution, Spells, Summons & Status Effects (`src/core/combat.ts`)**
  - **Deps:** `T1.3`, `T1.5`, `T1.6`
  - **Description:** Resolve melee/ranged attacks, AP+cooldown magic spells (no Mana bar), Elf **Animal Summoning** (player-controlled summon on the 100-AP timeline, max 1 per caster, scaling with Intellect & node rank), hit/crit/evade rolls, cover modifiers, status effects, force-drop skills, and unit incapacitation/death.
  - **Acceptance Criteria:** Deterministic unit tests verify damage formulas, spell cooldowns, summon lifecycle/cap, status durations, and death/downed transitions.

- [x] **T1.8 `[Medium]` Abduction, Carry, Rescue & Gear Recovery Mechanics (`src/core/objectives.ts`)**
  - **Deps:** `T1.7`
  - **Description:** Implement goblin pick-up/carry/escape logic for the intro fight, cowering NPC "Send Safe" (1-action trigger to flee toward village wall), and dungeon fallen-hero gear drop tiles that surviving teammates can pick up (respecting carry capacity).
  - **Acceptance Criteria:** Unit tests verify abduction/force-drop, NPC escape completion, and fallen-hero gear recovery.

- [x] **T1.9 `[Hard]` Tactical AI Controller (`src/core/ai.ts`)**
  - **Deps:** `T1.2`, `T1.3`, `T1.7`, `T1.8`
  - **Description:** Build role-based enemy AI supporting Snatcher/Abductor, Ranged/Slinger, Brute/Frontliner, Caster, and **Intelligent Leader + Minion** coordination (leaders buff/direct weaker minions; monsters respect cover, LOS, and 100-AP Burst tradeoffs).
  - **Acceptance Criteria:** AI never hangs or emits illegal moves; unit tests cover abductor behavior, ranged cover-seeking, and leader/minion priority.

---

## Milestone 2: Isometric 2.5D Pixel-Art Renderer & Input

- [x] **T2.1 `[Easy]` Pixel-Art Asset Pipeline & Atlas Manifest (`src/render/assets.ts`)**
  - **Deps:** `T0.1`
  - **Description:** Define sprite sheet / tileset loading, crisp nearest-neighbor (`imageSmoothingEnabled = false`) rendering conventions, and a typed asset manifest with placeholder pixel-art sprites so gameplay development isn't blocked on final art.
  - **Acceptance Criteria:** Loader preloads PNG sprite sheets and falls back cleanly to crisp placeholder pixel tiles if an asset is missing.

- [x] **T2.2 `[Hard]` Isometric 2.5D Projection, Camera & Depth-Sorted Renderer (`src/render/isoRenderer.ts`)**
  - **Deps:** `T1.2`, `T2.1`
  - **Description:** Build the Isometric 2.5D Canvas renderer: world↔screen coordinate math, painter's-algorithm depth sorting `(x + y)` for tiles/walls/props/units, camera pan/zoom with HUD-safe fit padding, and crisp pixel-art scaling across desktop and mobile DPRs.
  - **Acceptance Criteria:** 60fps smooth pan/zoom, zero z-fighting between units and walls/cottages, and accurate tile picking under cursor/touch.

- [x] **T2.3 `[Medium]` Tactical Overlays, Fog of War & Path/LOS Previews (`src/render/overlays.ts`)**
  - **Deps:** `T1.4`, `T2.2`
  - **Description:** Render reachable movement diamonds (normal AP vs. Burst AP color-coding), A* path previews, cover shield icons, attack range & LOS indicators, Overwatch threat zones, miasma particle haze, and Fog of War shrouds.
  - **Acceptance Criteria:** Overlays remain high-contrast and legible on small mobile screens.

- [x] **T2.4 `[Medium]` Unit Animations, Floating Combat Text & VFX (`src/render/vfx.ts`)**
  - **Deps:** `T2.2`
  - **Description:** Implement sprite idle/move/attack/hit/downed states, projectile arcs, damage/heal/status floating numbers, Reaction trigger flashes, and hit-stop/screen-shake micro-juice.
  - **Acceptance Criteria:** Visual animations queue cleanly with combat actions and never desync from core state.

- [x] **T2.5 `[Hard]` Unified Touch & Mouse/Keyboard Input Controller (`src/input/controller.ts`)**
  - **Deps:** `T2.2`
  - **Description:** Implement desktop mouse (hover preview, click to act, drag-pan, wheel-zoom, keyboard hotkeys) and mobile touch (two-tap confirm for move/attack, pinch-to-zoom, single-finger drag-pan, tap-to-inspect).
  - **Acceptance Criteria:** Both desktop and mobile touch workflows are tested in browser DevTools mobile emulation with zero stuck taps or accidental moves.

- [x] **T2.6 `[Easy]` Combat HUD & Action Dock (`src/ui/combatHud.ts`)**
  - **Deps:** `T0.4`, `T2.5`
  - **Description:** Build responsive bottom skill/action bar (showing AP cost + Burst warning), selected unit card, locked difficulty badge (`🔒`), end-turn button, and inspect tooltip.
  - **Acceptance Criteria:** HUD never overlaps critical map controls and adapts cleanly to portrait/landscape mobile and desktop viewports.

- [x] **T2.7 `[Medium]` Timeline Bar with Live Ghost Preview (`src/ui/timelineBar.ts`)**
  - **Deps:** `T1.5`, `T2.6`
  - **Description:** Render the top Othercide-style timeline showing unit portraits ordered by next turn CT, active Overwatch/Reaction icons, and a live ghost marker showing where the active unit will land on hover/preview.
  - **Acceptance Criteria:** Hovering any move tile or skill immediately updates the ghost position and Burst indicator.

---

## Milestone 3: Intro Mission, Difficulty Lock & Muster Flow

- [x] **T3.1 `[Easy]` Difficulty, Game Mode & Permanent Lock System (`src/core/difficulty.ts`)**
  - **Deps:** `T0.4`
  - **Description:** Implement Easy / Normal / Hard presets (starting muster points, intro enemy count, dungeon scaling multipliers) and Story vs. Endless mode rules (Story Mode target floor: **50** on Easy, **100** on Normal/Hard; Endless: uncapped) with immutable playthrough lock enforced at creation and displayed across HUD/modals.
  - **Acceptance Criteria:** Mode and difficulty cannot be changed once a playthrough starts; Normal budget cleanly funds 4 villagers + 1 weapon + 1 item each.

- [x] **T3.2 `[Easy]` Intro Village Map & Starting Roster Data (`src/data/introVillage.ts`)**
  - **Deps:** `T0.4`
  - **Description:** Port the Oakhaven village map layout, escape tiles, cowering NPC positions, and 8 starting villagers into clean typed data modules.
  - **Acceptance Criteria:** Map loads cleanly in the new Isometric 2.5D renderer with zero obstructed NPCs or blocked paths.

- [x] **T3.3 `[Medium]` Intro Muster & Loadout Screen (`src/ui/musterScreen.ts`)**
  - **Deps:** `T3.1`, `T3.2`
  - **Description:** Build the mode/difficulty-select → character-muster screen where players spend starting Muster Points to activate 1–4 villagers and equip starter weapon/item loadouts (plus Auto-Kit button). Unactivated villagers spawn as cowering NPCs.
  - **Acceptance Criteria:** Budget math updates live, prevents overspending, and passes the exact squad + NPC roster into the intro battle.

- [x] **T3.4 `[Medium]` Intro Battle Victory/Loss & Starting Village Bonus (`src/core/introFlow.ts`)**
  - **Deps:** `T1.8`, `T3.3`
  - **Description:** Handle intro fight completion: tally surviving playable villagers and rescued NPCs, compute the permanent starting village bonus, and transition seamlessly into the Village Hub.
  - **Acceptance Criteria:** Surviving villagers directly convert into starting resources/bonuses; villager death/abduction rules apply only to the intro battle.

- [x] **T3.5 `[Medium]` Title Screen & 3-Slot Playthrough Selector (`src/ui/titleScreen.ts`)**
  - **Deps:** `T3.1`, `T3.3`
  - **Description:** Build the main title screen with 3 playthrough slots showing locked mode (`Story` / `Endless`), locked difficulty, floor progress (e.g., `Floor 24/50` or `Floor 63`), village summary, and New / Continue / Delete actions.
  - **Acceptance Criteria:** Players can start Story or Endless playthroughs and manage up to 3 independent slots cleanly.

---

## Milestone 4: Classless Skill Trees, Races, Gear & Loot

- [x] **T4.1 `[Easy]` Equipment, Waystone & Item Catalog (`src/data/items.ts`)**
  - **Deps:** `T0.4`
  - **Description:** Define Weapons (`Polearm`, `Bow`, `Heavy`, `Sword`, `Knife`, Dwarf-only `Blunderbuss`), Armor, Trinkets (including the **Craftable Waystone**), Consumables/Potions, and Magic Scrolls across starter/crafted tiers and superior dungeon-only rare/boss drop tables. Enforce the rule that Smithy-crafted gear never beats top dungeon drops.
  - **Acceptance Criteria:** Every weapon/item links to its corresponding skill tree ID and 100-AP skill/cooldown definitions.

- [x] **T4.2 `[Easy]` Launch Hero Races & Racial Skill Options (`src/data/races.ts`)**
  - **Deps:** `T0.4`
  - **Description:** Define the **3 v1.0 launch races** — **Human** (starter), **Dwarf**, and **Elf** (Guildhall unlocks) — with 6-stat affinities, race-specific skill tree branch options, and exclusive tree tags (Dwarf: Blunderbuss; Elf: Animal Summoning).
  - **Acceptance Criteria:** Race data cleanly integrates with skill tree node visibility and prerequisites.

- [x] **T4.3 `[Easy]` Skill Tree Data Definitions (`src/data/skillTrees.ts`)**
  - **Deps:** `T4.1`, `T4.2`
  - **Description:** Author structured node graphs (**8–10 nodes/tree**, **5–10 ranks/node**) for: (1) Always-open **6-Stat tree** (Vitality, Might, Agility, Intellect, Resolve, Perception), (2) **7 Item trees** (`Polearm`, `Bow`, `Heavy`, `Sword`, `Knife`, `Potions`, Dwarf `Blunderbuss`), and (3) **7 Magic trees** (`Frost`, `Fire`, `Earth`, `Air`, `Light`, `Dark`, Elf `Animal Summoning`).
  - **Acceptance Criteria:** Graph validator unit test confirms no orphan nodes, cyclic prerequisites, or broken IDs.

- [x] **T4.4 `[Hard]` Classless Skill Tree Engine & Unlock Rules (`src/core/progression.ts`)**
  - **Deps:** `T4.3`
  - **Description:** Implement XP/leveling (**1 Skill Point/level**, **no respec**), always-open 6-Stat nodes, battle-use unlock tracking for item trees, magic scroll unlock tracking (gated by Magic Tower), 5-point retirement bypasses (**Training Yard** for item trees, **Magic Tower** for magic trees), and race-specific node checks.
  - **Acceptance Criteria:** Unit tests verify: (a) 6 stats open at Level 0, (b) item/magic trees stay locked until battle-use/scroll unless unlocked via retirement, (c) multi-rank node caps (5–10), (d) racial nodes/trees restricted to matching races.

- [x] **T4.5 `[Medium]` Village-Only Equipment, Personal Bags & Workshop Cart (`src/core/inventory.ts`)**
  - **Deps:** `T4.1`
  - **Description:** Manage the 4 equipment slots (Weapon, Armor, Trinket/Waystone, Consumable), village stash, **per-hero personal loot bags** (expanded by Workshop Backpacks; drop on hero's tile on death), and the **shared Workshop Cart** (bulk storage lost only on full wipe). Enforce village-only gear swapping.
  - **Acceptance Criteria:** Unit tests confirm mid-dungeon stash swaps are blocked, personal bag drops on death, and Cart persists as long as at least one hero extracts.

- [x] **T4.6 `[Medium]` Loot Generation, Chests & Boss Drop Tables (`src/core/loot.ts`)**
  - **Deps:** `T1.1`, `T4.1`
  - **Description:** Generate depth-scaled gold, crafting materials, magic scrolls, and rare/boss gear drops with rarity tiers/affixes that outscale Smithy gear.
  - **Acceptance Criteria:** Deeper floors produce statistically better loot; boss kills guarantee high-tier drops.

- [x] **T4.7 `[Medium]` Skill Tree Viewer & Allocation UI (`src/ui/skillTreeUi.ts`)**
  - **Deps:** `T4.4`
  - **Description:** Build an interactive mobile-friendly skill tree UI showing open Stat nodes, locked/unlocked Item & Magic trees, Training Yard mastery badges, and highlighted Race-specific nodes.
  - **Acceptance Criteria:** Players can inspect locked unlock conditions ("Use in battle or retire a hero with 5 pts to Training Yard") and spend skill points smoothly.

- [x] **T4.8 `[Medium]` Hero Sheet & Village Loadout UI (`src/ui/loadoutUi.ts`)**
  - **Deps:** `T4.5`, `T4.7`
  - **Description:** Build the village hero roster & 4-slot equipment screen showing resulting active skills, AP costs, carry weight, and hero stats before embarking on an expedition.
  - **Acceptance Criteria:** Equipping/unequipping items updates displayed active skills and AP costs immediately.

---

## Milestone 5: Procedural Dungeon, Story Finale, Enemies & Bosses

- [x] **T5.1 `[Easy]` 10 Depth-Banded Monster Families & Boss Catalog (`src/data/enemies.ts`)**
  - **Deps:** `T0.4`
  - **Description:** Define **10 monster families** rotating every **10 dungeon floors** (Floors 1–10, 11–20, …, 91–100), Intelligent Leader + Minion pairing rules, milestone Bosses (every 5–7 floors), and the Floor 50 / Floor 100 Story climax encounters.
  - **Acceptance Criteria:** Every enemy has 100-AP stats, AI role, loot table, and 10-floor depth band configured.

- [x] **T5.2 `[Easy]` Interactive Dungeon Objects Catalog (`src/data/dungeonObjects.ts`)**
  - **Deps:** `T0.4`
  - **Description:** Define Loot Chests, Traps (spike, miasma snare, alarm), Shrines (risk/reward buffs or heals), and Miasma Vents (periodic hazard emitters that can be sealed/triggered).
  - **Acceptance Criteria:** All object types specify AP interaction cost, visibility in Fog of War, and effect payloads.

- [x] **T5.3 `[Hard]` Fully Procedural Dungeon Floor Generator (`src/core/procgen.ts`)**
  - **Deps:** `T1.1`, `T1.2`, `T5.1`, `T5.2`
  - **Description:** Generate playable tactical grids from scratch per floor: connected rooms & corridors, tactical cover placement, miasma pockets, interactive objects, Entrance/extraction zone, Stairs down, and guaranteed path connectivity.
  - **Acceptance Criteria:** Fuzz test across 500 random seeds verifies 100% connectivity from Entrance to Stairs, valid cover density, and zero stuck spawns.

- [x] **T5.4 `[Medium]` Interactive Object Resolution & Traps (`src/core/interactions.ts`)**
  - **Deps:** `T1.7`, `T5.2`, `T5.3`
  - **Description:** Wire chest looting, trap triggering/disarming, shrine activation, and miasma vent behavior into combat turns and Fog of War.
  - **Acceptance Criteria:** Unit tests verify trap triggers on movement, chest loot additions to personal bag/Cart, and vent miasma spread.

- [x] **T5.5 `[Hard]` Encounter Spawner & Leader/Minion Squad Builder (`src/core/encounters.ts`)**
  - **Deps:** `T1.1`, `T5.1`, `T5.3`
  - **Description:** Populate procedural floors with depth-appropriate enemy pods from the current 10-floor family, pairing stronger intelligent leaders with weaker minions, generating dedicated Boss arenas every 5–7 floors, and guaranteeing the Story Mode climax triggers on Floor 50 (Easy) or Floor 100 (Normal/Hard).
  - **Acceptance Criteria:** Encounter budgets scale smoothly with floor depth and locked difficulty; bosses appear reliably every 5–7 floors and on Story Mode final floors.

- [x] **T5.6 `[Hard]` Push-Your-Luck Expedition, Waystone & Extraction Flow (`src/core/expedition.ts`)**
  - **Deps:** `T3.1`, `T4.5`, `T5.3`, `T5.5`
  - **Description:** Manage multi-floor delves: per-floor Granary food ration consumption (with ~15–20% partial HP recovery; starvation/forced extract when empty), **Waystone** floor-memory recording/delve-jump/high-AP combat emergency escape (lost if unrecovered on death), full-clear auto-exit, **individual Stairs staging** (hero leaves fight safely and waits for squad), **individual Entrance extraction** (early full-squad extract raises Miasma Pressure), permanent hero death, and extraction rules.
  - **Acceptance Criteria:** Unit tests verify ration burn/healing, Waystone memory & escape, Stairs staging without two-floor combat, early-extract Miasma spike, and loot/Cart extraction rules.

- [x] **T5.7 `[Medium]` Expedition HUD, Loot Bag & Floor Transition UI (`src/ui/expeditionUi.ts`)**
  - **Deps:** `T5.6`
  - **Description:** Build food/ration meter, current floor indicator (showing `/50` or `/100` in Story Mode), personal bag + Cart capacity bars, Waystone jump selector at delve start, and the between-floor modal ("Descend Deeper" vs. "Extract to Village").
  - **Acceptance Criteria:** Players clearly see remaining rations, carry capacity, Waystone remembered floors, and risk/reward before descending.

- [x] **T5.8 `[Medium]` Boss Encounter UI & Telegraphing (`src/ui/bossUi.ts`)**
  - **Deps:** `T2.7`, `T5.5`
  - **Description:** Add boss health bar, phase indicators, and clear ground/timeline telegraphs for boss special abilities.
  - **Acceptance Criteria:** Boss telegraphs are unmistakable on both desktop and mobile screens.

- [x] **T5.9 `[Medium]` Story Mode Climaxes (Easy→Normal Wave & Normal/Hard→Endless 4-Hero Epilogue) (`src/ui/storyVictoryUi.ts`)**
  - **Deps:** `T5.6`, `T6.4`, `T6.7`
  - **Description:** Implement both Story Mode endings: (1) **Easy Floor 50** triggers the massive village-destroying monster wave, scores defense performance into carry-over bonuses, and restarts the playthrough in **Normal difficulty**; (2) **Normal/Hard Floor 100** shows the miasma-clearing story exposition, lets the player select **4 carry-over heroes**, and launches a **new Endless Mode playthrough** in a fresh village.
  - **Acceptance Criteria:** Both transitions preserve exact carry-over state (defense bonuses for Easy→Normal; 4 chosen heroes with their stats/skill trees/gear for Normal/Hard→Endless).

---

## Milestone 6: Village Hub, 8 Buildings, Retirement & Miasma Raids

- [x] **T6.1 `[Easy]` Village Building Upgrade Data (`src/data/buildings.ts`)**
  - **Deps:** `T0.4`
  - **Description:** Define upgrade tiers, gold/material costs, and effects for all 8 buildings: **Smithy**, **Barracks**, **Training Yard**, **Apothecary**, **Magic Tower**, **Guildhall**, **Workshop**, and **Granary**.
  - **Acceptance Criteria:** All 8 buildings have balanced multi-tier progression tables.

- [x] **T6.2 `[Medium]` Village Simulation, Crafting & Free Baseline Recruitment (`src/core/village.ts`)**
  - **Deps:** `T4.1`, `T4.2`, `T6.1`
  - **Description:** Implement building upgrades, Smithy gear/Waystone crafting (capped below dungeon drops), Apothecary consumable crafting, Workshop backpack/Cart upgrades, Granary ration upgrades, Guildhall race unlocks (Dwarf, Elf), and **always-available free baseline recruits** (at Barracks starting level) so saves never softlock.
  - **Acceptance Criteria:** Unit tests verify crafting costs, building unlocks, starting-level scaling, and zero-gold recruitment safety.

- [x] **T6.3 `[Medium]` 3-Way Hero Retirement System (`src/core/retirement.ts`)**
  - **Deps:** `T4.4`, `T6.2`
  - **Description:** Implement choosing **1 of 3 retirement destinations** per surviving hero: **Barracks** (adds Legacy XP scaled by hero level to raise new-recruit starting level up to Barracks cap), **Training Yard** (permanently unlocks an item skill tree with 5+ pts), or **Magic Tower** (permanently unlocks a magic skill tree with 5+ pts).
  - **Acceptance Criteria:** Retiring removes the hero from the active roster, applies the single chosen permanent village bonus, and logs the hero in the village memorial.

- [x] **T6.4 `[Hard]` Miasma Pressure Clock & Periodic Village Raids (`src/core/miasmaClock.ts`)**
  - **Deps:** `T3.2`, `T5.5`, `T6.2`
  - **Description:** Track the rising Miasma Pressure meter across turns/expeditions (including spikes from full-squad early extraction); delving reduces pressure, while hitting 100% triggers a **Village Defense Raid** on the village map. Losing a raid risks defender permadeath and applies a **temporary village output debuff** until a delve clears the miasma (no building destruction outside the Easy Floor 50 story event).
  - **Acceptance Criteria:** Delving reliably pushes back pressure; raid victory clears the meter; raid loss applies the temporary village debuff cleanly without destroying buildings.

- [x] **T6.5 `[Medium]` Village Hub Screen & Building Navigation UI (`src/ui/villageHub.ts`)**
  - **Deps:** `T6.2`, `T6.4`
  - **Description:** Build the interactive pixel-art Village Hub showing all 8 buildings, Miasma Pressure gauge, current gold/materials, roster summary, and "Launch Expedition" entry point.
  - **Acceptance Criteria:** Every building opens its dedicated modal/panel cleanly on mobile and desktop.

- [x] **T6.6 `[Medium]` Building Panels (Smithy, Apothecary, Guildhall, Barracks, Training Yard) (`src/ui/buildingPanels.ts`)**
  - **Deps:** `T6.3`, `T6.5`
  - **Description:** Implement interactive UI panels for crafting, upgrading buildings, recruiting unlocked races, and retiring eligible heroes to the Barracks or Training Yard.
  - **Acceptance Criteria:** Eligibility checks (e.g., 5+ skill tree points for Training Yard) are clearly communicated in the UI.

- [x] **T6.7 `[Easy]` Expedition Debrief & Hero Memorial Screen (`src/ui/debriefUi.ts`)**
  - **Deps:** `T5.6`, `T6.3`
  - **Description:** Display post-expedition loot extracted, XP/level-ups, fallen heroes, recovered gear, and quick prompts to retire veteran heroes or head to the Village Hub.
  - **Acceptance Criteria:** Debrief accurately reflects surviving vs. fallen outcomes and transitions cleanly back to the village.

---

## Milestone 7: Saves, Audio, Android (Capacitor) & Release Polish

- [x] **T7.1 `[Hard]` Ironman Auto-Save Engine & Platform Storage (`src/storage/saveManager.ts`)**
  - **Deps:** `T0.4`, `T5.6`, `T6.2`
  - **Description:** Implement schema-versioned serialization for 3 Ironman playthrough slots with auto-save after every combat turn and village action, backed by `IndexedDB` / `localStorage` (web) and **Capacitor Filesystem** (Android), plus JSON export/import.
  - **Acceptance Criteria:** Reloading mid-combat or mid-village restores exact state (including RNG seed, Fog of War, timeline, and locked difficulty); JSON round-trip passes unit tests.

- [x] **T7.2 `[Medium]` Audio Engine, Chiptune Music & Pixel SFX (`src/audio/audioManager.ts`)**
  - **Deps:** `T0.1`
  - **Description:** Build Web Audio / HTMLAudio manager supporting seamless looping chiptune tracks (Village, Dungeon, Boss, Raid), crisp pixel SFX triggers, mobile audio-unlock on first gesture, and independent Music/SFX volume sliders.
  - **Acceptance Criteria:** Audio respects mute/volume settings persisted across sessions and never throws autoplay errors on Android/mobile browsers.

- [x] **T7.3 `[Easy]` Settings, Audio & Save Export/Import Modal (`src/ui/settingsUi.ts`)**
  - **Deps:** `T7.1`, `T7.2`
  - **Description:** Add accessible settings drawer for Music/SFX volumes, combat animation speed, touch confirm toggle, and JSON save export/import.
  - **Acceptance Criteria:** Settings persist immediately and apply live without reloading.

- [x] **T7.4 `[Easy]` Pixel-Art Asset Integration Pass (`assets/`)**
  - **Deps:** `T2.1`, `T5.1`, `T6.5`
  - **Description:** Generated crisp isometric 2.5D pixel-art PNG sprite sheets under `public/assets/sprites/` via `scripts/generate-sprites.mjs` with exact manifest dimension verification tests (`src/render/assets.test.ts`), downed rotation, and hit-flash support.
  - **Acceptance Criteria:** Zero missing textures or blurry scaling artifacts on 1x, 2x, and 3x DPR screens.

- [ ] **T7.5 `[Hard]` Capacitor Android Setup, Build & Mobile QA (`android/`)**
  - **Deps:** `T2.5`, `T7.1`, `T7.2`
  - **Description:** `capacitor.config.ts` is ready; run `npx cap add android && npx cap sync android` on an environment with Android SDK/Gradle to configure app icon/splash, safe-area insets, back-button handling, and signed release APK/AAB build.
  - **Acceptance Criteria:** Release APK/AAB builds cleanly and runs smoothly on an Android device/emulator with working Ironman saves and touch controls.

- [x] **T7.6 `[Medium]` End-to-End Automated Smoke & Regression Suite (`src/core/fullLoop.test.ts`)**
  - **Deps:** `T3.4`, `T5.6`, `T6.4`, `T7.1`
  - **Description:** Automated end-to-end playthrough test covering: locked difficulty & Muster → intro battle → village upgrades & Waystone crafting → procedural dungeon delve & extraction → 5-pt Training Yard retirement → free Dwarf recruit → Ironman JSON export/import.
  - **Acceptance Criteria:** Suite passes headlessly in CI with zero errors.

- [x] **T7.7 `[Medium]` Balance Tuning, Onboarding Tooltips & Release Polish**
  - **Deps:** `T7.4`, `T7.5`, `T7.6`
  - **Description:** Added first-time dismissible contextual onboarding tooltips (`src/ui/tooltips.ts`) for Oakhaven rescue/abduction, Village 3-way retirement, and Waystone/ration delves, plus turn-loop freeze & HUD layout fixes.
  - **Acceptance Criteria:** Playtest through intro battle + dungeon delves + village hub completes smoothly with zero softlocks or freezes.
