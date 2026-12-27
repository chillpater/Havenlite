# Havenlite (Miasma Hold) — Game Design Document

> **Status:** LOCKED — Final Build Design v1.0 (All 6 Interview Rounds Complete)  
> **Prototype Reference:** [`index.html`](./index.html) (single-file HTML5 Canvas prototype)

---

## 1. Vision & Core Pillars

- **Setting:** High-fantasy post-apocalypse. Monster-filled dungeons erupt across the land, spewing monsters and toxic miasma. The player leads a small walled village whose defenders start as ordinary villagers (farmers, hunters, bakers, weavers, elders) rather than trained heroes.
- **Core Fantasy:** Desperate, tactical survival where every action has a time cost, every villager matters, and identity comes from the gear you put in their hands.
- **Core Pillars:**
  1. **Timeline Tactics (Othercide-style):** Movement and actions cost Action Points (AP) up to a per-turn cap; spending AP delays the unit's next turn on the timeline (with Burst risk/reward).
  2. **Classless, Gear-Driven Builds:** No rigid character classes. A character's active skills and role are defined by their equipped weapon and items (plus unlocked Magic Tower skill trees).
  3. **High-Stakes Extraction & Protection:** In the intro battle, goblins abduct villagers; in endless dungeon delves, deeper floors yield better resources, but only surviving heroes carry loot back to the village.
  4. **Permanent Difficulty per Playthrough:** Easy, Normal, and Hard difficulties are locked for the duration of a playthrough, governing starting muster points and enemy pressure.

---

## 2. Tech Stack & Target Platforms (Locked — Round 1)

- **Architecture:** Modular **TypeScript + Vite** web application (rewrite of the single-file prototype into clean, testable modules).
- **Target Platforms:**
  - **Web Browser** (desktop & mobile responsive).
  - **Android** (Google Play / APK via **Capacitor** wrapper).
  - *Out of scope for final build:* iOS, Steam/desktop native wrappers.

---

## 3. Art Direction (Locked — Round 1)

- **Visual Style:** **Pixel art** (custom sprites, tilesets, UI elements, and effects).
- **Viewpoint:** **Isometric 2.5D only** (locked in Round 4; drops the prototype's Top-Down 2D toggle to keep custom pixel-art asset production focused).

---

## 4. Game Modes, Length & Structure (Locked)

- **Game Modes:**
  - **Story Mode:** Roguelite progression with a defined victory endpoint determined by difficulty:
    - **Easy:** Ends after completing **Dungeon Level 50**.
    - **Normal & Hard:** Ends after completing **Dungeon Level 100**.
  - **Endless Mode:** No fixed ending; players push deeper into the dungeon and build up their village indefinitely.
- **Difficulty Lock:** Easy / Normal / Hard selected at playthrough start and permanent for that playthrough.

---

## 5. Roguelite Loop & Progression (Locked — Round 2)

- **Intro Battle (Village Defense):**
  - The opening mission is the village defense fight (goblins incapacitating and abducting villagers; cowering NPCs sent to safety).
  - Villager death/abduction only occurs in this opening fight.
  - Surviving villagers grant a small starting bonus to the village.
- **Core Loop (Push-Your-Luck Dungeon Expeditions):**
  - Players send squads (1–4 heroes) on expeditions into the dungeon to gather resources for upgrading the village.
  - Deeper dungeon levels yield better resources, but encounters scale up in difficulty.
  - **Extraction Rule:** Only surviving heroes carry loot back to the village.
- **Hero Permadeath & Recruitment:**
  - Heroes who die in a dungeon are **permanently dead**.
  - New recruits start at **Level 0** (baseline, raised via Barracks retirements) and can only equip/swap gear while in the village.
- **Persistent Town & Hero Retirement:**
  - **Town upgrades persist** across expeditions.
  - Heroes who survive an expedition can either **delve again** or **retire** to permanently upgrade the town (including raising the starting level of new recruits via the Barracks).

---

## 6. Town & Overworld Layer (Locked — Round 3)

- **Village Buildings & Upgrades:**
  1. **Smithy** — Craft and unlock weapons and gear.
  2. **Barracks** — Surviving heroes who retire here permanently raise the starting level of newly recruited heroes.
  3. **Training Yard** — When a hero with **5+ points** in an item skill tree retires here, that item's skill tree is unlocked for future heroes without needing to first unlock it via battle use.
  4. **Apothecary** — Craft consumables (e.g. healing poultices, bandages, smoke herbs).
  5. **Magic Tower** — Once unlocked, enables magic skill trees for heroes (opened via using appropriate magic scrolls).
  6. **Guildhall** — Unlocking and upgrading opens new playable hero races.
  7. **Workshop** — Unlock carts and backpacks so squads can carry more loot back from expeditions.
  8. **Granary** — Expands food supplies, allowing heroes to stay on expeditions longer and push deeper before extracting.
- **Economy & Currencies (Hybrid):**
  - **Muster Points** are used exclusively for the opening village defense fight (activating starting villagers and equipping their initial gear).
  - After the intro fight, dungeon expeditions yield **materials & gold** spent on crafting gear and upgrading village buildings.
- **Dungeon Structure (One Giant Dungeon):**
  - A single giant dungeon below/beside the village (capped at Floor 50 on Easy or Floor 100 on Normal/Hard in **Story Mode**, or uncapped in **Endless Mode**).
  - Players push deeper floor by floor, unlocking **shortcuts / checkpoints** via town upgrades so future squads don't always have to restart from Floor 1.
- **Miasma Pressure & Periodic Raids:**
  - A **Miasma Pressure meter** rises over time and triggers a **village defense raid** unless pushed back by delving into the dungeon.

---

## 7. Tactical Combat & Maps (Locked — Round 4)

- **Viewpoint:** **Isometric 2.5D only** (dropping the Top-Down 2D toggle to keep custom pixel-art asset production focused and maintainable).
- **Timeline & AP System (100-AP Scale):**
  - High-granularity **100-AP scale** (Othercide-style) to support fine-grained speed and cost differences across weapons, skills, and hero races.
  - Movement and actions spend AP up to a per-turn cap; spending past the Burst threshold adds a timeline delay penalty before the unit's next turn.
- **Dungeon Map Generation:**
  - **Fully procedural grid generation** — rooms, corridors, cover, and miasma hazards generated algorithmically per floor.
  - Intro village defense & periodic miasma village raids use the village map layout.
- **Tactical Mechanics:**
  - **Cover & Line of Sight (LOS)** (carried forward from prototype).
  - **Miasma Tiles** (environmental hazard zones).
  - **Fog of War** — unexplored rooms and corridors remain hidden until spotted by a hero.
  - **Reaction / Overwatch Skills** — Othercide-style timeline interrupts that trigger on enemy movement or actions.
  - **Interactive Dungeon Objects** — loot chests, traps, shrines, and miasma vents.

---

## 8. Characters, Equipment & Enemies (Locked — Round 5)

- **Classless Skill Trees & Progression:**
  - **Stat Nodes:** Character stats live inside the skill tree and are **open from the start**.
  - **Item Skill Trees:** Each item/weapon type has its own skill tree. A hero must **use the item in battle** to open its skill tree—until a hero with **5 points** in that tree **retires to the Training Yard**, permanently bypassing the battle-use gate for future heroes.
  - **Magic Skill Trees:** Opened by using the appropriate **magic scroll** in battle (requires Magic Tower).
  - **Hero Races:** Unlocked via the Guildhall; each race grants **special race-specific options/nodes** inside skill trees.
- **Equipment Slots & Gear Recovery:**
  - **4 Equipment Slots:** **Weapon**, **Armor**, **Trinket**, and **Consumable**.
  - **Gear Loss on Death:** A fallen hero's equipped gear is **lost unless recovered** by a surviving teammate during the expedition (subject to carry capacity).
  - Heroes can only equip/swap gear while in the village.
- **Gear Scaling, Loot & Crafting:**
  - **Dungeon Loot is King:** Rare and top-tier gear is found in **dungeon chests** and dropped by **bosses**.
  - **Smithy Crafting:** Upgrading the Smithy allows crafting stronger baseline/starting gear using rare materials, **but crafted gear never surpasses top dungeon-found gear**.
- **Enemy Families, Squad Composition & Bosses:**
  - **Depth-Banded Monster Groups:** Monster families escalate by dungeon depth.
  - **Mixed Tactical Encounters:** Stronger, intelligent monsters may appear leading/accompanied by weaker monsters as minions.
  - **Milestone Bosses:** Boss encounters occur every **5–7 dungeon floors**.

---

## 9. UX, Audio, Monetization & Production (Locked — Round 6)

- **Save System (Auto-save Ironman):**
  - **3 Playthrough Slots**, each with its permanently locked difficulty (`Easy`, `Normal`, `Hard`).
  - Automatic Ironman saving after every tactical turn and every village action.
  - Storage: `IndexedDB` / `localStorage` on Web, **Capacitor Filesystem** on Android, plus **JSON export/import** for manual backups and cross-device transfer.
- **Controls & Accessibility:**
  - Full parity across **touch (mobile/Android)** (two-tap confirm, pinch-to-zoom, drag-pan, thumb-friendly bottom dock) and **mouse + keyboard (desktop web)**.
  - Pixel-crisp integer/clean scaling, readable HUD typography, and timeline preview clarity.
- **Audio Direction:**
  - **Chiptune / pixel-fantasy soundtrack** with distinct looping themes (Village, Dungeon Delve, Boss Encounter, Village Raid).
  - **Crisp pixel SFX** (UI feedback, weapon hits, magic spells, reaction interrupts, abduction alerts, miasma ambience) with separate Music/SFX volume sliders and mute toggle.
- **Monetization & Distribution:**
  - **Premium / Zero Pay-to-Win** — e.g. paid Android app (or free web demo + paid full Android unlock). No ads, no lootboxes, no pay-to-win IAP.
- **Execution Model:**
  - **Solo developer + AI coding assistants** — all work in [`TASKS.md`](./TASKS.md) is scoped into clean, self-contained, PR-sized tasks tagged `Easy`, `Medium`, or `Hard`.

---

## 10. Target Codebase Architecture (TypeScript + Vite)

```text
src/
├── core/           # Pure deterministic simulation (zero DOM/Canvas deps)
│   ├── types.ts        # Shared data models (Unit, Tile, Item, SkillTree, Village, Save)
│   ├── grid.ts         # Pathfinding (A*), LOS, cover, fog of war, miasma tiles
│   ├── timeline.ts     # 100-AP Othercide timeline, Burst penalty, Reaction/Overwatch queue
│   ├── combat.ts       # Action resolution, damage, status effects, abduction, gear drop/recovery
│   ├── ai.ts           # Tactical AI (roles, leader+minion coordination, goblin abduct/escape)
│   ├── procgen.ts      # Procedural dungeon floor generator (rooms, corridors, chests, traps, shrines)
│   ├── progression.ts  # Classless skill trees (stats, item trees, magic scrolls, race nodes, Training Yard)
│   ├── village.ts      # 8 buildings, crafting, retirement, miasma pressure clock, checkpoints
│   └── economy.ts      # Intro muster budget + post-intro gold/materials, carry capacity, food/Granary
├── data/           # Static JSON/TS content catalogs (items, skill trees, races, enemies, bosses, buildings)
├── render/         # Isometric 2.5D Canvas/WebGL pixel-art renderer, sprite sheets, animations, fog, VFX
├── input/          # Unified touch (2-tap, pinch, pan) + mouse/keyboard controller
├── ui/             # HUD, timeline bar, muster screen, village hub, skill tree viewer, save slots
├── audio/          # Music manager + pixel SFX playback & volume controls
├── storage/        # Save serializer, schema versioning, IndexedDB + Capacitor Filesystem + JSON export/import
└── main.ts         # App bootstrap & screen state machine
```

