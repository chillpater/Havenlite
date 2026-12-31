# Havenlite (Miasma Hold) — Game Design Document

> **Status:** LOCKED — Final Build Design v1.1 (6-Round Design Interview + Deep-Dive Refinement Complete)  
> **Prototype Reference:** [`index.html`](./index.html) (single-file HTML5 Canvas prototype)

---

## 1. Vision & Core Pillars

- **Setting:** High-fantasy post-apocalypse. Monster-filled dungeons erupt across the land, spewing monsters and toxic miasma. The player leads a small walled village whose defenders start as ordinary villagers (farmers, hunters, bakers, weavers, elders) rather than trained heroes.
- **Core Fantasy:** Desperate, tactical survival where every action has a time cost, every villager matters, and identity comes from the gear and skills you forge through battle.
- **Core Pillars:**
  1. **Timeline Tactics (Othercide-style):** Movement and actions cost Action Points (100-AP scale); spending AP delays the unit's next turn linearly, with a flat Burst penalty past 50 AP.
  2. **Classless, Gear & Tree-Driven Builds:** No rigid character classes. Stats are open from the start, while item and magic skill trees unlock through battle use, magic scrolls, or hero retirements.
  3. **High-Stakes Extraction & Protection:** In the intro battle, goblins abduct villagers; in dungeon delves, deeper floors yield better resources, but only surviving heroes carry loot (and Waystones) back to the village.
  4. **Permanent Difficulty per Playthrough:** Easy, Normal, and Hard difficulties are locked for the duration of a playthrough, governing starting muster points, enemy pressure, and Story Mode arc.

---

## 2. Tech Stack & Target Platforms (Locked)

- **Architecture:** Modular **TypeScript + Vite** web application (rewrite of the single-file prototype into clean, testable modules).
- **Target Platforms:**
  - **Web Browser** (desktop & mobile responsive).
  - **Android** (Google Play / APK via **Capacitor** wrapper).
  - *Out of scope for final build:* iOS, Steam/desktop native wrappers.

---

## 3. Art Direction (Locked)

- **Visual Style:** **Pixel art** (custom sprites, tilesets, UI elements, and effects).
- **Viewpoint:** **Isometric 2.5D only** (drops the prototype's Top-Down 2D toggle to keep custom pixel-art asset production focused and maintainable).

---

## 4. Game Modes, Length & Story Arc (Locked)

- **Story Mode:** Roguelite progression with difficulty-driven story climaxes:
  - **Easy (Ends at Dungeon Level 50 → Transitions to Normal):** Clearing Floor 50 triggers a **massive monster wave** that destroys much of the town. Based on how well the player defends the village, the playthrough awards **carry-over defense bonuses** and seamlessly restarts in **Normal difficulty**.
  - **Normal & Hard (Ends at Dungeon Level 100 → Flows into Endless):** Clearing Floor 100 triggers **story exposition** showing the miasma clearing from the village. The player selects a team of **4 heroes** to journey out and find/help other villages, launching a **new Endless Mode playthrough** with those **4 carry-over heroes** in a **fresh village**.
- **Endless Mode:** Uncapped dungeon progression with no fixed ending (playable directly in its own slot or entered via the Normal/Hard Story Mode epilogue).
- **Difficulty & Mode Lock:** Selected at playthrough start and permanent for that playthrough (aside from the intentional Easy Story Mode → Normal transition).

---

## 5. Roguelite Loop, Extraction & Survival (Locked)

- **Intro Battle (Village Defense):**
  - The opening mission is the village defense fight (goblins incapacitating and abducting villagers; cowering NPCs sent to safety).
  - Villager death/abduction only occurs in this opening fight.
  - Surviving villagers grant a small starting bonus to the village.
- **Core Loop (Push-Your-Luck Dungeon Expeditions):**
  - Players send squads (1–4 heroes) into the dungeon to gather resources and loot to upgrade the village.
  - Deeper floors yield better resources, but encounters scale up in difficulty.
  - **Granary Food & Attrition:** Descending to each new floor consumes **food rations per living hero** and grants a small partial HP recovery (**~15–20% HP**); primary healing comes from potions, magic, and shrines. Running out of food forces extraction or applies heavy starvation debuffs.
  - **Floor Clear & Individual Descent/Extraction:**
    - **Full Clear:** Defeating all monsters on a floor automatically opens the squad Descend / Extract choice.
    - **Stairs (Individual Descent):** Any hero reaching the Stairs can descend individually—leaving the current fight safely and **staging at the Stairs** until remaining teammates also descend, extract, or fall (no simultaneous two-floor combat).
    - **Entrance (Individual Extraction):** Any hero reaching the Entrance can extract early. If **all heroes extract early** without clearing the floor, **Miasma Pressure increases**.
  - **Extraction & Carry Capacity:**
    - Only surviving heroes carry loot back to the village.
    - **Per-Hero Bags + Shared Cart:** Each hero has a personal loot bag (expanded by Workshop Backpacks) that **drops on their tile if they die** (recoverable by surviving teammates). The Workshop **Cart** provides shared bulk storage, lost only on a full squad wipe.
- **Hero Permadeath, Wipe Safety & Recruitment:**
  - Heroes who die in a dungeon are **permanently dead**.
  - New recruits start at **Level 0** (raised via Barracks Legacy retirements) and can only equip/swap gear while in the village.
  - **No Softlocks:** The village always provides **free baseline recruits** (at the current Barracks starting level) so a full squad wipe hurts (lost veterans, gear, loot, Waystones) without bricking the save.
- **Persistent Town & 3-Way Hero Retirement:**
  - **Town upgrades persist** across expeditions.
  - **Story-Driven Unlocks:**
    - After the **first successful delve** (≥1 hero returns), the **Village Elder** asks for someone to help organize Oakhaven's defenses, opening **Hero Retirement** (Barracks & Training Yard).
    - The **first time a hero spends a point in any Magic Skill Tree**, the Elder asks them to stay and teach others, opening **Magic Tower Retirement**.
  - Surviving heroes can either **delve again** or **retire** to **one of three buildings** (player chooses 1 per retiring hero):
    1. **Barracks** — Adds Legacy XP (scaled by hero level) to permanently raise new-recruit starting level (+1 per threshold, capped by Barracks tier).
    2. **Training Yard** — Permanently unlocks an **item skill tree** (if the hero has 5+ points invested in it) for all future heroes.
    3. **Magic Tower** — Permanently unlocks a **magic skill tree** (if the hero has 5+ points invested in it) for all future heroes.

---

## 6. Town, Waystones & Miasma Pressure (Locked)

- **Village Buildings & Upgrades (7 Buildings — Guildhall Removed):**
  1. **Smithy** — Craft and unlock weapons, armor, and gear (including Waystones). Crafted gear scales with rare materials, but never surpasses top dungeon-found gear.
  2. **Barracks** — Manages free baseline recruits across unlocked races (**Human** from start; **Dwarf** & **Elf** unlocked by rescuing captives on **Floors 6–10**) and houses the Legacy XP pool from retiring heroes to permanently raise new-recruit starting level.
  3. **Training Yard** — Retiring a hero with **5+ points** in an item skill tree permanently unlocks that item tree for future heroes without needing battle-use first.
  4. **Apothecary** — Craft consumables (healing poultices, bandages, smoke herbs, potions).
  5. **Magic Tower** — Enables magic skill trees (opened via magic scrolls); retiring a hero with **5+ points** in a magic skill tree permanently unlocks that magic tree for future heroes (unlocked after a hero first invests a point in magic).
  6. **Workshop** — Unlocks backpacks (per-hero carry slots) and the shared squad Cart for bulk loot.
  7. **Granary** — Expands food ration supplies so squads can descend more floors per expedition.
- **Economy & Currencies (Hybrid):**
  - **Muster Points** are used exclusively for the opening village defense fight (activating starting villagers and equipping their initial gear).
  - After the intro fight, expeditions yield **gold & crafting materials** spent on gear crafting and building upgrades.
- **Dungeon Shortcuts — Craftable Waystone (Trinket Slot):**
  - A craftable **Trinket** that **remembers dungeon floors cleared while equipped**.
  - Must be equipped at the start of an expedition to jump straight to any remembered floor.
  - **High-Stakes Risk:** If the bearer dies and the Waystone is not recovered and returned to town, **the Waystone and its remembered floors are lost**.
  - **Emergency Combat Escape:** Can be channeled during combat (high AP cost, e.g. **60–80 AP**) to teleport the bearer safely back to town; the Waystone **stays intact** and preserves its remembered floors.
- **Miasma Pressure & Periodic Village Raids:**
  - A **Miasma Pressure meter** rises over time (and spikes if an entire squad extracts early from a floor) and triggers a **Village Defense Raid** unless pushed back by delving.
  - **Raid Loss Consequence:** Defending heroes risk **permadeath**, and losing a raid applies a **temporary village output debuff** until a subsequent dungeon delve clears the miasma (no building destruction outside the Easy Floor 50 story climax).

---

## 7. Tactical Combat & Maps (Locked)

- **Viewpoint:** **Isometric 2.5D only**.
- **100-AP Timeline & Burst Formula:**
  - **Max AP per Turn:** `100 AP`.
  - **CT Delay:** Linear — CT delay equals total AP spent (`CT += apSpent`).
  - **Burst Penalty:** Spending **`> 50 AP`** in a single turn adds a flat **`+35 CT`** Burst delay penalty.
- **Magic Casting:** **AP + Cooldowns** (no Mana bar; stronger spells cost more AP and carry 1–3 turn cooldowns).
- **Dungeon Map Generation:**
  - **Fully procedural grid generation** — rooms, corridors, cover, and miasma hazards generated algorithmically per floor.
  - Intro village defense, periodic miasma raids, and the Easy Floor 50 climax use the village map layout.
- **Tactical Mechanics:**
  - **Cover & Line of Sight (LOS)** (carried forward from prototype).
  - **Miasma Tiles** (environmental hazard zones).
  - **Fog of War** — unexplored rooms and corridors remain hidden until spotted by a hero.
  - **Reaction / Overwatch Skills** — Othercide-style timeline interrupts that trigger on enemy movement or actions.
  - **Interactive Dungeon Objects** — loot chests, traps, shrines, and miasma vents.
- **In-Combat UI & Ergonomics (Locked):**
  - **Minimalist Tactical Frame:** Slim top Timeline Bar, compact bottom Action Dock, and collapsible corner widgets keeping ≥80% of the viewport open on PC and mobile.
  - **Timeline-Driven Navigation & Boss Tracking:** Tapping/clicking any chip on the top Timeline Bar pans the camera to that unit. Boss turns and boss countdown events (e.g., Ritual timers, Dungeon Core spawns) are tracked directly as chips on the top Timeline Bar (no separate boss HUD strip and no combat speed toggle).
  - **Bottom Action Dock & 4 Persistent Tabs:** Explicit selectable **Move** mode alongside **4 always-visible tabs** (disabled when empty so positions never shift):
    - **Weapon:** Equipped weapon's unlocked active skills (pulled live from the 2-hub skill tree).
    - **Magic:** Unlocked learned spells.
    - **Items (Item Use):** Potions/consumables, **Magic Scrolls**, and **Waystone Escape**.
    - **Utility:** Overwatch / Reaction and Interact.
  - **Contextual Interactions:** Standing adjacent to (or on) a cowering villager, chest, shrine, stairs, or exit surfaces a highlighted contextual action button in the dock **and** allows clicking/tapping the object directly on the map.
  - **Segmented 100-AP Bar & Burst Feedback:** Visual 50-AP Burst line (teal safe zone `0–50`, amber/crimson Burst zone `51–100`) with hover/tap highlight of exact AP cost and live pulsing ghost marker on the top Timeline Bar (`+35 BURST` when crossing 50 AP).
  - **Adaptive Confirmation + PC Settings Toggle:** PC defaults to hover-preview + single-click execute, with a **Two-Click Combat Confirmation** toggle in Settings to switch PC to two-click (preview → confirm) mode; mobile/touch always uses two-tap (preview → confirm).
  - **Minimal On-Map Telemetry (No Inspection Panels):** Compact HP bar, cover shield pips, status icons, and faction-colored ground rings (blue hero, green NPC, red enemy, amber passive 3rd-party that flips to red once aggroed). Aiming shows only floating **Hit %** and **Damage range**; successful hits append `(Weak)` or `(Resist)` next to final damage when ±30% elemental affinity applies.
  - **Secondary Info & Camera:** Compact Floor/Objective pill in the top-right, collapsible Combat Log drawer (latest event shows briefly as a toast), drag-pan, pinch/wheel zoom, plus corner **Recenter (`⌖`)** and **Zoom Cycle** buttons (`≥44px` thumb-friendly dock buttons on mobile).

---

## 8. Characters, Races, Skill Trees, Gear & Enemies (Locked)

- **6 Core Stats (Always-Open Stat Tree):**
  - **Vitality** (HP), **Might** (melee damage & carry), **Agility** (accuracy, evade & crit), **Intellect** (magic & summon potency), **Resolve** (miasma & status resistance), **Perception** (ranged accuracy & Fog of War sight).
- **3 Launch Races (v1.0):**
  - **Human** (starter), **Dwarf** (unlocked by rescuing a Dwarf captive on **Floors 6–10**), **Elf** (unlocked by rescuing an Elf captive on **Floors 6–10**).
  - Racial identity is driven by innate racial traits and **6-spoke hub swaps** (no extra racial side-nodes inside shared trees):
    - **Dwarf:** `Blunderbuss` replaces `Bow` on the Martial Hub (Dwarves cannot use `Bow`).
    - **Elf:** `Animal Summoning` replaces `Dark` on the Magic Hub (Elves cannot use `Dark`).
- **Two-Hub 6-Spoke Skill Tree Architecture:**
  - **Hub 1 — Martial / Stat Hub:** Central **6-Stat Hub** (open from Level 0) with **6 Item Skill Trees** radiating visually outward: `Polearm`, `Bow` *(Dwarf: `Blunderbuss`)*, `Heavy (Axe/Mace)`, `Sword`, `Knife`, `Potions`. Unlock purely via **battle use** or **Training Yard 5-pt retirement** (no stat-point gate required).
  - **Hub 2 — Direct 6-Spoke Magic Wheel:** Separate hub with the **Magic Tower** icon at the center (no extra center nodes) and **6 Magic Skill Trees** radiating straight out: `Frost`, `Fire`, `Earth`, `Air`, `Light`, `Dark` *(Elf: `Animal Summoning`)*. Unlock via **Magic Tower + matching scroll use** or **Magic Tower 5-pt retirement**.
  - **Node Structure & Scaling:**
    - **9 bespoke nodes per Item/Magic tree:** **5–6 Active Skills** + **3–4 Carry-Over Passives**.
    - **1-Rank Pass-Through:** Investing **1 Skill Point** in a parent node immediately unlocks its children; **Ranks 2–10** are optional mastery scaling.
    - **Pure Numerical Scaling:** Rank 1 unlocks an active skill; Ranks 2–10 add steady % damage, healing, or accuracy scaling.
    - **Weapon-Bound Actives + Carry-Over Passives:** Active weapon skills require that matching weapon equipped, while **passive nodes remain active even when switching weapons**.
    - **Progression:** 1 Skill Point per hero level, 5–10 ranks per node, no respec.
  - **Animal Summoning (Elf-only):** Summoned animals act on the 100-AP timeline under player control, max 1 active summon per caster, scaling with Intellect and node level.
- **Equipment Slots & Gear Recovery:**
  - **4 Equipment Slots:** **Weapon**, **Armor**, **Trinket** (e.g., Waystone), and **Consumable**.
  - **Gear Loss on Death:** A fallen hero's equipped gear and personal bag drop on their tile and are **lost unless recovered** by a surviving teammate.
  - Heroes can only equip/swap gear while in the village.
- **Gear Scaling, Loot & Crafting:**
  - **Dungeon Loot is King:** Rare and top-tier gear is found in **dungeon chests** and dropped by **bosses**.
  - **Smithy Crafting:** Upgrading the Smithy allows crafting stronger baseline gear using rare materials, **but crafted gear never surpasses top dungeon-found gear**.
- **10 Depth-Banded Monster Families (Rotating Every 10 Floors):**
  - **Roles & Progressive Ability Curve:** Core **5-role set** (`Minion`, `Ranged`, `Brute`, `Caster`, `Leader` + `Boss`) **plus 2–3 unique family-specific roles per family**, **±30% elemental weaknesses/resistances**, and **1 signature family trait**. Ability complexity scales with depth: **Goblinoids (F1–10)** have 1 signature role ability + family trait; mid families progressively grant extra abilities to intelligent members; **Fiends / Aberrations / Core (F71–100)** wield full multi-skill tactical kits (3–4 abilities) on most members. **No random Elites** — power spikes remain strictly tied to Intelligent Leaders and Milestone Bosses.
  - **Intelligence-Driven Burst (`>50 AP` / `+35 CT`):** Low-intelligence monsters/minions stay `≤50 AP` per turn; Intelligent Leaders, Fiends, and Aberrations deliberately **Burst** (`+35 CT`) to chain skills or secure kills.
  - **Multi-Tile Footprints (`1×1`, `1×2`, `2×2`, `3×3`, `4×4` Circle):** Pure choke-point physics — `2×2+` monsters cannot enter 1-tile corridors (while `1×2` creatures like Greater Nagas can slither along corridors), and boss chambers generate wide enough for `3×3` and `4×4` circular bosses. Standard multi-tile monsters share one HP pool, are targetable on any occupied tile (range/LOS measured to nearest occupied tile), and take damage once per AoE.
  - **Intelligent Creature Equipment Slots & Mid-Combat Looting:** Intelligent enemies use the **same 4 Equipment Slots as heroes** (`Weapon`, `Armor`, `Trinket`, `Consumable`). Swapping their equipped gear covers combat roles (melee, ranged, caster via scrolls) and **explicitly defines what loot drops on their tile when slain** — allowing heroes to loot dropped gear mid-battle without clearing the entire map.
    1. **F1–10 · Goblinoids** (Goblin, Goblin Slinger, Goblin Alchemist, Hobgoblin, Great Hob `2×2`, Orc Warrior, Orc Shaman, Orc Captain, Boss: Orc Warlord; plus Miasma-Raid-only **Goblin Wolf-Rider**) — pack tactics & town-raid abduction; no elemental affinities.
       - **Goblin Wolf-Rider (Miasma Burst Town Raid only):** Wolf and Goblin are two separate enemies occupying the same tile — targeted attacks roll **75% Wolf / 25% Goblin**, while AoE damage affects **both**.
       - **Great Hob (`2×2`):** A hobgoblin that lived long enough and ate enough for a 2nd growth spurt — bigger, fatter, stronger, just as dumb (never Bursts); has a **Charge** attack that smashes through destructible cover.
       - **Goblin Alchemist:** Throws **Smoke Screen** potions (severely reduces ranged projectile hit chance) and **Trip Vine** potions (doubles movement AP cost **into and out of** the affected square).
    2. **F11–20 · Ratkin** (Ratkin Skulker, Plague-Slinger, Gutter-Runner, Storm-Vermin, Rat-Ogre `2×2`, Plague-Priest, Packmaster, Boss: Plague-Lord) — swarm flanking & plague attrition; weak to Fire. *(Werebeasts reserved for a future overland sequel.)*
    3. **F21–30 · Reptiles (Evolutionary Chain)** — `Giant Lizard` → `Chameleon Stalker` / `Lizardfolk` → **`Lesser Naga`** → **`Naga`** → **`Greater Naga` (`1×2`)** → Boss: **Scale-Lord Sseth** — poison resistance & Fog ambush; weak to Frost.
       - **Lesser Naga (`1×1`):** Lizardfolk with cobra-like hoods; replaces Snakefolk Spitter.
       - **Naga (`1×1`):** Fully snake body with 2 arms.
       - **Greater Naga (`1×2`):** Larger serpentine form with **4 arms**; fills combat roles via equipped gear.
       - **Naga Venom Spit (1/battle):** Every Naga tier from **Lesser Naga** upward gets a ranged **Venom Spit** attack usable **once per battle**.
       - **Gear-Driven Roles:** Intelligent Reptiles (Lizardfolk & Naga tiers) spawn with hero-style equipment slots (`Weapon`, `Armor`, `Trinket`, `Consumable`) that define their role and can be looted directly when slain.
    4. **F31–40 · Fungoloids** (Mushroom Sporeling, Spore-Bomber, Cordyceps Carrier, Myconid Sporecaster, Fungal Sovereign) — death spore clouds/miasma; weak to Fire.
    5. **F41–50 · Trolls & Hags** (Cave Troll `2×2`, Bile-Troll `2×2`, Miasma Hag, Hex-Weaver, Coven Matron) — Troll HP regeneration halted by Fire; Hag hexes.
    6. **F51–60 · Spiders** (Giant Spider, Webspinner, Broodmother `2×2`, Arachne Matriarch) — web/snare tiles & poison.
    7. **F61–70 · Dragon Spawn** (Kobold Trapper, Flame-Wing Drake `2×2`, Cinder Drake `2×2`, Half-Dragon Knight) — elemental breath & armored scales.
    8. **F71–80 · Fiends** (Miasma Imp, Hellhound, Soul-Reaver, Pit-Binder, Abyssal Brute `2×2`, Pit Commander) — Fire/Dark resist, weak to Light/Frost; full skill kits.
    9. **F81–90 · Aberrations / Eldritch** (Void Eye, Chrono-Warper, Mind-Flayer, Star Herald) — CT/timeline warp & sanity/status disruption; full skill kits.
    10. **F91–100 · Approaching the Core** (Prism Sentinel `2×2`, Core Conduit, Core Arcanist, Core Harbinger) — mixed elite squads from all families.
  - **Endless Mode (>Floor 100):** **Full Chaos Mix** blending leaders & minions from all 10 families with escalating stats.
- **3rd-Party / Unaligned Monsters (Any Floor · Depth-Weighted Rarity · 3-Way Combat):**
  - **Depth-Weighted Rarity:** Any type and size of 3rd-party monster can appear on **any** dungeon floor, but stronger/larger varieties become **increasingly rare on earlier floors** (the largest varieties like Greater Elementals or `3×3` Cubes are extremely rare early and may not appear for many delves).
  - **Walkable Corpse Markers:** Slain living monsters leave a non-blocking corpse on their tile storing a nutrition pool equal to their **original `maxHp`** (consumed by Oozes or raised by Necromancers).
  - **Elementals:** **Earth, Air, Fire, Frost** × **Lesser (`1×1`), Normal (`1×1`/`2×2`), Greater (`2×2`/`3×3`)** tiers; unaligned unless summoner-controlled; turn hostile when magic is cast.
  - **Slime Family (3 Sub-Species; ignore Fungoloids, aggro on proximity):**
    1. **Slime:** Normal **splitting** variety & **elemental non-splitting** variety across **all 6 elemental schools** (`Frost`, `Fire`, `Earth`, `Air`, `Light`, `Dark`) in `1×1` and `2×2` sizes.
    2. **Ooze (Amorphous, Uncapped Growth, Per-Square HP):** Non-uniform contiguous shape where **each occupied square has its own HP bar** (destroying a square shrinks the Ooze; it dies when its last square falls). When larger than `1×1`, it moves by occupying an adjacent tile while giving up an edge tile. Feeding on a corpse absorbs HP at a rate equal to **the Ooze's attack damage** (up to the corpse's original `maxHp`), **first healing existing damage** across current squares before spilling overflow into a **new HP bar in a newly grown adjacent square** (uncapped).
    3. **Gelatinous Cube (`2×2` & `3×3`):** **Must always stay touching a wall** (wall-slide movement); signature attack deals acid damage + brief snare/stun (Engulf).
  - **Undead:** **Skeleton (fast, low HP)** and **Zombie (slow, strong, high damage resistance to everything except Fire)** **template variants of other dungeon monsters** (e.g. Skeleton Goblin Slinger, Zombie Cave Troll); unaligned unless necromancer-controlled; hostile to everything.
  - **3-Way Rules:** Unaligned monsters fight whoever triggers them (including dungeon enemies!). Peaceful/untriggered Slimes & Elementals do **not** block floor-clear; hostile threats do.
- **Intelligent Leaders & Mixed Boss Archetypes (Every 5–7 Floors):**
  - **Leader Mechanics:** Rally/Focus-Fire orders, Morale Break on Leader death, 100-AP Timeline Manipulation (haste minions / delay heroes), and Summoning/Reinforcements on cooldown.
  - **Boss Variety:** Most milestone bosses are supercharged Leaders commanding mixed pods, alongside signature multi-tile encounters:
    - **Troll Queen (F41–50, `3×3`):** Multi-phase bloated spawner that **bursts if she takes too much non-magical damage**, transforming the fight.
    - **Dragon Spawn Boss (F61–70, `4×4` Circle):** Massive **solo monster** titan.
    - **Eldritch Boss (F81–90, `3×3`):** **Ritual timer** — racing to stop a near-impossible mega-boss summon.
    - **Floor 100 Final Boss (Normal/Hard, `4×4` Circle): The Dungeon Core** — an intelligent crystal that spawns a **random monster from any family every round**, with all summons (even normally unaligned types) aligned against the heroes.

---

## 9. UX, Audio, Monetization & Production (Locked)

- **Save System (Auto-save Ironman):**
  - **3 Playthrough Slots**, each with its permanently locked mode & difficulty.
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
│   ├── types.ts        # Shared data models (GameMode, Difficulty, Unit, Hero, Enemy, Waystone, SkillTree, Village, Save)
│   ├── grid.ts         # Pathfinding (A*), LOS, cover, fog of war, miasma tiles
│   ├── timeline.ts     # 100-AP linear timeline +35 CT Burst penalty, Reaction/Overwatch queue
│   ├── combat.ts       # Action resolution, AP+cooldown spells, Animal Summoning, abduction, gear drop/recovery
│   ├── ai.ts           # Tactical AI (roles, leader+minion coordination, goblin abduct/escape)
│   ├── procgen.ts      # Procedural dungeon floor generator (rooms, corridors, chests, traps, shrines)
│   ├── progression.ts  # 6 stats + 7 item + 7 magic skill trees (8–10 nodes, 5–10 ranks, Training Yard/Magic Tower bypass)
│   ├── village.ts      # 8 buildings, crafting, 3-way retirement, Barracks Legacy pool, miasma pressure clock
│   └── expedition.ts   # Granary rations, Waystone memory/escape, Stairs staging, individual extraction, Story climaxes
├── data/           # Static JSON/TS content catalogs (items, 14 skill trees, 3 races, 10 monster families, bosses, buildings)
├── render/         # Isometric 2.5D Canvas pixel-art renderer, sprite sheets, animations, fog, VFX
├── input/          # Unified touch (2-tap, pinch, pan) + mouse/keyboard controller
├── ui/             # HUD, timeline bar, muster screen, village hub, skill tree viewer, save slots, story endings
├── audio/          # Music manager + pixel SFX playback & volume controls
├── storage/        # Save serializer, schema versioning, IndexedDB + Capacitor Filesystem + JSON export/import
└── main.ts         # App bootstrap & screen state machine
```
