/**
 * Canonical domain types and core constants for Havenlite (Miasma Hold).
 * Pure TypeScript definitions with zero DOM or rendering dependencies.
 */

export const SAVE_SCHEMA_VERSION = 1;
export const SAVE_SLOT_COUNT = 3;
export const MAX_SQUAD_SIZE = 4;

/** 100-AP Othercide-style timeline constants (GAME_DESIGN.md §7). */
export const MAX_AP_PER_TURN = 100;
export const BURST_AP_THRESHOLD = 50;
export const BURST_CT_PENALTY = 35;

/** Minimum points in an item/magic tree required to permanently unlock it via retirement. */
export const RETIREMENT_TREE_UNLOCK_POINTS = 5;

/** Number of dungeon floors per monster family band. */
export const FLOORS_PER_MONSTER_FAMILY = 10;

export type GameMode = 'story' | 'endless';
export type Difficulty = 'easy' | 'normal' | 'hard';

/** Story Mode climax floor per difficulty (Easy → Normal at 50; Normal/Hard → Endless at 100). */
export const STORY_TARGET_FLOOR: Readonly<Record<Difficulty, number>> = {
  easy: 50,
  normal: 100,
  hard: 100,
};

// ---------------------------------------------------------------------------
// Stats, Races & Skill Trees
// ---------------------------------------------------------------------------

export type StatKey = 'vitality' | 'might' | 'agility' | 'intellect' | 'resolve' | 'perception';

export type HeroStats = Record<StatKey, number>;

export type RaceId = 'human' | 'dwarf' | 'elf';

export type ItemTreeId =
  'polearm' | 'bow' | 'heavy' | 'sword' | 'knife' | 'potions' | 'blunderbuss'; // Dwarf-only

export type MagicTreeId =
  'frost' | 'fire' | 'earth' | 'air' | 'light' | 'dark' | 'animal_summoning'; // Elf-only

export type SkillTreeId = 'stats' | ItemTreeId | MagicTreeId;

export type SkillNodeKind = 'stat' | 'active' | 'passive';

export interface ActiveSkillMeta {
  apCost: number;
  cooldown: number;
  range: number;
  isReaction?: boolean;
}

export interface SkillNodeDef {
  id: string;
  treeId: SkillTreeId;
  name: string;
  description: string;
  nodeKind: SkillNodeKind;
  maxRank: number; // 5–10 ranks per node
  prerequisites: string[];
  /** Steady numerical % bonus per rank beyond Rank 1 (e.g. 8 = +8% per rank). */
  scalingPerRankPct?: number;
  /** Present when nodeKind === 'active'. */
  activeSkill?: ActiveSkillMeta;
  /** Optional active skill ID unlocked when rank >= 1. */
  grantsSkillId?: string;
}

export interface SkillTreeDef {
  id: SkillTreeId;
  name: string;
  hub: 'martial' | 'magic';
  category: 'stats' | 'item' | 'magic';
  /** If set, only heroes of this race can access the tree (e.g. Dwarf Blunderbuss, Elf Summoning). */
  exclusiveRace?: RaceId;
  /** Races that cannot access this tree because it is replaced by their racial swap (e.g. Dwarf loses Bow, Elf loses Dark). */
  excludedRaces?: RaceId[];
  nodes: SkillNodeDef[];
}

export interface HeroSkillProgress {
  /** Node ID -> invested rank (1..maxRank). */
  nodeRanks: Record<string, number>;
  /** Item trees unlocked on this hero via battle use (in addition to Training Yard globals). */
  battleUnlockedItemTrees: ItemTreeId[];
  /** Magic trees unlocked on this hero via scroll use (in addition to Magic Tower globals). */
  scrollUnlockedMagicTrees: MagicTreeId[];
}

// ---------------------------------------------------------------------------
// Equipment, Inventory & Waystone
// ---------------------------------------------------------------------------

export type EquipmentSlot = 'weapon' | 'armor' | 'trinket' | 'consumable';
export type ItemRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'boss';
export type ItemSource = 'starter' | 'crafted' | 'dungeon';

export interface WaystoneData {
  /** Floors cleared while this Waystone was equipped. */
  rememberedFloors: number[];
  /** AP cost to channel emergency combat escape back to town. */
  escapeApCost: number;
}

export interface ItemInstance {
  instanceId: string;
  templateId: string;
  name: string;
  slot: EquipmentSlot;
  rarity: ItemRarity;
  source: ItemSource;
  /** Associated item skill tree, if this item unlocks/scales with one. */
  itemTreeId?: ItemTreeId;
  /** If this consumable is a magic scroll, which magic tree it unlocks on use. */
  magicScrollTreeId?: MagicTreeId;
  /** Present on craftable Waystone trinkets. */
  waystone?: WaystoneData;
  /** Remaining uses for consumables; omitted for durable gear. */
  charges?: number;
  /** Stat bonuses or affix payloads. */
  statBonuses?: Partial<HeroStats>;
}

export interface HeroEquipment {
  weapon: ItemInstance | null;
  armor: ItemInstance | null;
  trinket: ItemInstance | null;
  consumable: ItemInstance | null;
}

export interface LootBundle {
  gold: number;
  materials: Record<string, number>;
  items: ItemInstance[];
}

export interface PersonalBag {
  capacity: number;
  loot: LootBundle;
}

export interface WorkshopCart {
  capacity: number;
  loot: LootBundle;
}

// ---------------------------------------------------------------------------
// Heroes, Enemies & Tactical Units
// ---------------------------------------------------------------------------

export type HeroStatus = 'active' | 'retired' | 'fallen';

export interface Hero {
  id: string;
  name: string;
  race: RaceId;
  status: HeroStatus;
  level: number;
  xp: number;
  unspentSkillPoints: number;
  baseStats: HeroStats;
  currentHp: number;
  maxHp: number;
  equipment: HeroEquipment;
  skillProgress: HeroSkillProgress;
  personalBag: PersonalBag;
  expeditionsCompleted: number;
  kills: number;
}

export type MonsterFamilyId =
  | 'goblinoids' // Floors 1–10: goblins, orcs, hobgoblins
  | 'ratkin' // Floors 11–20: ratkin skulkers, plague-slingers, storm-vermin, rat-ogres
  | 'reptiles' // Floors 21–30: giant lizards, lizardfolk, lesser/normal/greater naga
  | 'fungoloids' // Floors 31–40: mushroom folk, cordyceps hosts
  | 'trolls_hags' // Floors 41–50: trolls, hags
  | 'spiders' // Floors 51–60: giant spiders, spiderfolk
  | 'dragon_spawn' // Floors 61–70: kobolds, half-dragons, drakes
  | 'fiends' // Floors 71–80: demons, devils
  | 'aberrations' // Floors 81–90: eldritch horrors
  | 'core_mix'; // Floors 91–100+: approaching the core (mix of all)

export type ThirdPartyMonsterKind = 'slime' | 'undead' | 'elemental';

export type ElementType = 'physical' | 'frost' | 'fire' | 'earth' | 'air' | 'light' | 'dark';

export type EnemyRole = 'snatcher' | 'ranged' | 'brute' | 'caster' | 'leader' | 'minion' | 'boss';

export type UnitFaction = 'player' | 'enemy' | 'npc' | 'summon' | 'unaligned';

export type StatusEffectId =
  'poison' | 'miasma_burn' | 'guard' | 'smoke_evade' | 'stun' | 'starving' | 'chilled' | 'burning';

export interface StatusEffectInstance {
  id: StatusEffectId;
  remainingTurns: number;
  magnitude: number;
}

export interface ReactionStance {
  id: string;
  skillId: string;
  trigger: 'enemy_enters_range' | 'enemy_attacks_ally' | 'enemy_moves';
  range: number;
  remainingTriggers: number;
}

export type FootprintShape = '1x1' | '1x2' | '2x2' | '3x3' | '4x4_circle' | 'amorphous';

export type SlimeSubspecies = 'splitting' | 'elemental' | 'ooze' | 'cube';

export type ElementalTier = 'lesser' | 'normal' | 'greater';

export type UndeadTemplateKind = 'skeleton' | 'zombie';

export interface OozeCell {
  pos: GridPos;
  hp: number;
  maxHp: number;
}

export interface CorpseMarker {
  id: string;
  sourceUnitName: string;
  sourceTemplateId?: string;
  pos: GridPos;
  /** Original maxHp of the slain monster (max total nutrition an Ooze can absorb). */
  originalMaxHp: number;
  /** Remaining unconsumed HP pool in this corpse. */
  remainingHp: number;
  family?: MonsterFamilyId;
}

export interface GridPos {
  x: number;
  y: number;
}

export interface CombatUnit {
  id: string;
  sourceHeroId?: string;
  ownerUnitId?: string; // Present for Elf Animal Summons
  templateId?: string;
  name: string;
  faction: UnitFaction;
  role?: EnemyRole;
  /** Family-specific tactical archetype tag (e.g. 'sapper', 'webspinner', 'soul_reaver'). */
  uniqueRole?: string;
  family?: MonsterFamilyId;
  pos: GridPos;
  /** Grid footprint shape (default '1x1'). */
  footprint?: FootprintShape;
  /** Present on Amorphous Oozes: each occupied tile has its own HP bar. */
  oozeCells?: OozeCell[];
  /** Base attack damage (also governs Ooze corpse-absorption rate per action). */
  attackDamage?: number;
  /** True for Gelatinous Cubes (2x2 / 3x3) that must always touch at least one wall tile. */
  mustTouchWall?: boolean;
  /** True for intelligent enemies (Leaders, Fiends, Aberrations, Bosses) allowed to Burst (>50 AP). */
  canBurst?: boolean;
  slimeSubspecies?: SlimeSubspecies;
  elementalAffinity?: ElementType;
  undeadKind?: UndeadTemplateKind;
  hp: number;
  maxHp: number;
  /** Current timeline counter (lower acts sooner). */
  ct: number;
  /** Remaining AP during the unit's active turn (0..100). */
  apRemaining: number;
  /** AP already spent during the current turn (0..100). */
  apSpentThisTurn: number;
  /** Skill ID -> remaining cooldown turns. */
  cooldowns: Record<string, number>;
  statuses: StatusEffectInstance[];
  reaction: ReactionStance | null;
  downed: boolean;
  /** ID of unit currently being carried (e.g. goblin abducting a villager). */
  carryingUnitId?: string;
  /** True when an NPC villager has been instructed to flee toward safety. */
  fleeingToSafety?: boolean;
  /** Partner unit ID when two separate enemies share one tile (e.g. Goblin Wolf-Rider). */
  mountedPairId?: string;
  /** Role within a mounted pair: 'mount' (75% targeted) or 'rider' (25% targeted). */
  mountRole?: 'mount' | 'rider';
  /** Hero-style 4-slot equipment on intelligent creatures (covers roles & defines mid-combat loot). */
  equipment?: HeroEquipment;
  /** Once-per-battle ability IDs already spent in the current battle (e.g. 'naga_venom_spit'). */
  oncePerBattleUsed?: string[];
  /** Present on Floors 6–10 dungeon captives (Dwarf or Elf) waiting to be freed via Interact. */
  captiveRace?: Exclude<RaceId, 'human'>;
  /** True once a dungeon captive has been freed and joined as a controllable/escorted ally. */
  captiveFreed?: boolean;
}

export interface TimelineEntry {
  unitId: string;
  ct: number;
  isGhost?: boolean;
  isBurst?: boolean;
}

// ---------------------------------------------------------------------------
// Map, Tiles, Fog & Interactive Dungeon Objects
// ---------------------------------------------------------------------------

export type TileKind =
  | 'floor'
  | 'wall'
  | 'half_cover'
  | 'full_cover'
  | 'miasma'
  | 'entrance'
  | 'stairs'
  | 'escape'
  | 'safe_zone';

export type FogState = 'unseen' | 'explored' | 'visible';

export type TileEffectKind = 'smoke_screen' | 'trip_vine';

export interface TileEffect {
  kind: TileEffectKind;
  remainingTurns: number;
}

export type DungeonObjectKind = 'chest' | 'trap' | 'shrine' | 'miasma_vent' | 'dropped_loot';

export interface DungeonObject {
  id: string;
  kind: DungeonObjectKind;
  pos: GridPos;
  consumed: boolean;
  /** Visible only when discovered/in LOS (e.g. traps). */
  revealed: boolean;
  /** Present on chests and fallen-hero dropped_loot tiles. */
  loot?: LootBundle;
}

export interface Tile {
  x: number;
  y: number;
  kind: TileKind;
  fog: FogState;
  miasmaIntensity: number;
}

export interface MapState {
  width: number;
  height: number;
  tiles: Tile[][];
  objects: DungeonObject[];
  /** Walkable corpse markers left by slain living monsters (for Ooze feeding & Necromancy). */
  corpses?: CorpseMarker[];
  /** Temporary tactical tile effects keyed by `x,y` (e.g. Alchemist smoke_screen, trip_vine). */
  tileEffects?: Record<string, TileEffect[]>;
}

// ---------------------------------------------------------------------------
// Village Hub, Buildings & Retirement
// ---------------------------------------------------------------------------

export type BuildingId =
  'smithy' | 'barracks' | 'training_yard' | 'apothecary' | 'magic_tower' | 'workshop' | 'granary';

export type RetirementDestination = 'barracks' | 'training_yard' | 'magic_tower';

export interface MemorialRecord {
  heroId: string;
  name: string;
  race: RaceId;
  level: number;
  outcome: 'retired' | 'fallen';
  retirementDestination?: RetirementDestination;
  unlockedTreeId?: ItemTreeId | MagicTreeId;
  floorOfDeath?: number;
}

export interface VillageState {
  gold: number;
  materials: Record<string, number>;
  buildingLevels: Record<BuildingId, number>;
  /** Legacy XP accumulated by heroes retiring to the Barracks. */
  barracksLegacyXp: number;
  /** Current starting level for newly recruited heroes. */
  recruitStartingLevel: number;
  /** Permanently unlocked via Training Yard 5+ pt retirements. */
  unlockedItemTrees: ItemTreeId[];
  /** Permanently unlocked via Magic Tower 5+ pt retirements. */
  unlockedMagicTrees: MagicTreeId[];
  /** Playable races unlocked (always includes 'human'; Dwarf & Elf via F6–10 captive rescues). */
  unlockedRaces: RaceId[];
  /** Story unlock: true once ≥1 hero returns from the first delve and the Elder opens retirement. */
  retirementUnlocked?: boolean;
  /** Story unlock: true once a hero first invests in a magic tree and the Elder opens Magic Tower retirement. */
  magicTowerRetirementUnlocked?: boolean;
  /** 0..100; hitting 100 triggers a periodic Village Defense Raid. */
  miasmaPressure: number;
  /** True after losing a raid until cleared by a dungeon delve. */
  raidDebuffActive: boolean;
  stash: ItemInstance[];
  roster: Hero[];
  memorial: MemorialRecord[];
}

// ---------------------------------------------------------------------------
// Expedition & Save File
// ---------------------------------------------------------------------------

export interface CombatState {
  turnNumber: number;
  activeUnitId: string;
  units: CombatUnit[];
  missionKind: 'intro_village' | 'dungeon_floor' | 'village_raid' | 'story_easy_climax';
}

export interface ExpeditionState {
  currentFloor: number;
  foodRations: number;
  maxFoodRations: number;
  squadHeroIds: string[];
  /** Heroes who used the Stairs and are safely waiting for the rest of the squad. */
  stagedAtStairsHeroIds: string[];
  /** Heroes who extracted early via Entrance or Waystone escape. */
  extractedHeroIds: string[];
  /** Heroes killed during this expedition. */
  fallenHeroIds: string[];
  cart: WorkshopCart;
  map: MapState;
  combat: CombatState;
}

export interface SaveFile {
  schemaVersion: number;
  slotIndex: 0 | 1 | 2;
  mode: GameMode;
  difficulty: Difficulty;
  /** True once the playthrough has started (difficulty/mode locked). */
  locked: boolean;
  createdAt: string;
  updatedAt: string;
  deepestFloorReached: number;
  introCompleted: boolean;
  storyCompleted: boolean;
  /** Serialized Mulberry32 PRNG seed state for deterministic Ironman resume. */
  rngState: number;
  village: VillageState;
  activeExpedition: ExpeditionState | null;
}
