import { createEmptyMap, setTile } from '../core/grid';
import type { GridPos, HeroStats, ItemTreeId, MapState } from '../core/types';

export interface IntroVillagerTemplate {
  id: string;
  name: string;
  background: string;
  spawnPos: GridPos;
  baseStats: HeroStats;
  maxHp: number;
}

export interface StarterGearOption {
  id: string;
  name: string;
  slot: 'weapon' | 'consumable';
  cost: number;
  itemTreeId?: ItemTreeId;
  summary: string;
}

export const INTRO_VILLAGERS: readonly IntroVillagerTemplate[] = [
  {
    id: 'bram',
    name: 'Bram',
    background: 'Farmer',
    spawnPos: { x: 4, y: 5 },
    baseStats: { vitality: 6, might: 6, agility: 4, intellect: 3, resolve: 5, perception: 4 },
    maxHp: 26,
  },
  {
    id: 'lyra',
    name: 'Lyra',
    background: 'Hunter',
    spawnPos: { x: 4, y: 8 },
    baseStats: { vitality: 4, might: 4, agility: 7, intellect: 4, resolve: 4, perception: 7 },
    maxHp: 22,
  },
  {
    id: 'torin',
    name: 'Torin',
    background: 'Woodcutter',
    spawnPos: { x: 5, y: 6 },
    baseStats: { vitality: 6, might: 7, agility: 4, intellect: 3, resolve: 5, perception: 4 },
    maxHp: 28,
  },
  {
    id: 'maren',
    name: 'Maren',
    background: 'Herbalist',
    spawnPos: { x: 5, y: 9 },
    baseStats: { vitality: 5, might: 3, agility: 5, intellect: 7, resolve: 6, perception: 5 },
    maxHp: 23,
  },
  {
    id: 'aldous',
    name: 'Elder Aldous',
    background: 'Village Elder',
    spawnPos: { x: 6, y: 4 },
    baseStats: { vitality: 4, might: 3, agility: 4, intellect: 7, resolve: 7, perception: 6 },
    maxHp: 20,
  },
  {
    id: 'hilda',
    name: 'Baker Hilda',
    background: 'Baker',
    spawnPos: { x: 11, y: 6 },
    baseStats: { vitality: 6, might: 5, agility: 4, intellect: 4, resolve: 6, perception: 4 },
    maxHp: 25,
  },
  {
    id: 'pip',
    name: 'Weaver Pip',
    background: 'Weaver',
    spawnPos: { x: 8, y: 10 },
    baseStats: { vitality: 4, might: 3, agility: 7, intellect: 5, resolve: 5, perception: 6 },
    maxHp: 21,
  },
  {
    id: 'tobi',
    name: 'Young Tobi',
    background: 'Shepherd',
    spawnPos: { x: 9, y: 4 },
    baseStats: { vitality: 4, might: 4, agility: 6, intellect: 4, resolve: 4, perception: 6 },
    maxHp: 20,
  },
];

export const STARTER_WEAPONS: readonly StarterGearOption[] = [
  { id: 'unarmed', name: 'Unarmed', slot: 'weapon', cost: 0, summary: 'Basic shove & punch' },
  {
    id: 'pitchfork',
    name: 'Pitchfork',
    slot: 'weapon',
    cost: 6,
    itemTreeId: 'polearm',
    summary: 'Reach 2 · Force Drop',
  },
  {
    id: 'shortbow',
    name: 'Shortbow',
    slot: 'weapon',
    cost: 6,
    itemTreeId: 'bow',
    summary: 'Range 5 · Overwatch',
  },
  {
    id: 'hatchet',
    name: 'Hatchet',
    slot: 'weapon',
    cost: 6,
    itemTreeId: 'heavy',
    summary: 'High melee dmg · Cleave',
  },
  {
    id: 'shortsword',
    name: 'Rusty Blade',
    slot: 'weapon',
    cost: 6,
    itemTreeId: 'sword',
    summary: 'Balanced · Low AP',
  },
  {
    id: 'iron_spear',
    name: 'Iron Spear',
    slot: 'weapon',
    cost: 9,
    itemTreeId: 'polearm',
    summary: 'Reach 2 · High dmg + Drop',
  },
  {
    id: 'hunting_bow',
    name: 'Hunting Bow',
    slot: 'weapon',
    cost: 9,
    itemTreeId: 'bow',
    summary: 'Range 6 · High crit',
  },
];

export const STARTER_ITEMS: readonly StarterGearOption[] = [
  { id: 'none', name: 'None', slot: 'consumable', cost: 0, summary: 'Empty slot' },
  {
    id: 'bandage',
    name: 'Bandage',
    slot: 'consumable',
    cost: 3,
    itemTreeId: 'potions',
    summary: 'Heal +8 HP',
  },
  {
    id: 'poultice',
    name: 'Healing Poultice',
    slot: 'consumable',
    cost: 4,
    itemTreeId: 'potions',
    summary: 'Heal +12 HP & cure poison',
  },
  {
    id: 'smoke_herb',
    name: 'Smoke Herb',
    slot: 'consumable',
    cost: 4,
    itemTreeId: 'potions',
    summary: '+30 Evade for 2 turns',
  },
  {
    id: 'buckler',
    name: 'Wood Buckler',
    slot: 'consumable',
    cost: 5,
    summary: 'Guard (+4 dmg reduction)',
  },
  {
    id: 'lantern_charm',
    name: 'Lantern Charm',
    slot: 'consumable',
    cost: 6,
    summary: '+2 Vision & Miasma resist',
  },
];

export const INTRO_GOBLIN_SPAWNS: readonly GridPos[] = [
  { x: 15, y: 2 },
  { x: 15, y: 4 },
  { x: 15, y: 6 },
  { x: 15, y: 8 },
  { x: 15, y: 10 },
  { x: 14, y: 3 },
  { x: 14, y: 7 },
  { x: 14, y: 11 },
  { x: 13, y: 2 },
  { x: 13, y: 11 },
];

/**
 * Builds the 18x14 Oakhaven intro village map (T3.2).
 * West inner wall holds `safe_zone` tiles for fleeing NPCs; east perimeter holds `escape` tiles
 * where goblin abductors attempt to flee with downed villagers.
 */
export function createOakhavenIntroMap(): MapState {
  const map = createEmptyMap(18, 14);

  // Outer north/south perimeter walls
  for (let x = 0; x < map.width; x++) {
    setTile(map, { x, y: 0 }, { kind: 'wall' });
    setTile(map, { x, y: map.height - 1 }, { kind: 'wall' });
  }

  // West village inner wall with safe_zone gate tiles
  for (let y = 1; y < map.height - 1; y++) {
    if (y >= 4 && y <= 9) {
      setTile(map, { x: 0, y }, { kind: 'safe_zone' });
    } else {
      setTile(map, { x: 0, y }, { kind: 'wall' });
    }
  }

  // East edge escape tiles for goblin abductors
  for (let y = 2; y < map.height - 2; y++) {
    setTile(map, { x: map.width - 1, y }, { kind: 'escape' });
  }

  // Cottages (full cover) placed cleanly away from all villager spawns
  const cottages: GridPos[] = [
    { x: 3, y: 2 },
    { x: 4, y: 2 },
    { x: 7, y: 2 },
    { x: 8, y: 2 },
    { x: 3, y: 11 },
    { x: 4, y: 11 },
    { x: 10, y: 9 },
    { x: 11, y: 9 },
  ];
  for (const pos of cottages) {
    setTile(map, pos, { kind: 'full_cover' });
  }

  // Fences, wagons, and crates (half cover)
  const halfCover: GridPos[] = [
    { x: 7, y: 5 },
    { x: 7, y: 6 },
    { x: 7, y: 8 },
    { x: 10, y: 5 },
    { x: 12, y: 4 },
    { x: 12, y: 8 },
  ];
  for (const pos of halfCover) {
    setTile(map, pos, { kind: 'half_cover' });
  }

  // Creeping miasma wisps near the east breach
  const miasmaTiles: GridPos[] = [
    { x: 13, y: 5 },
    { x: 14, y: 5 },
    { x: 14, y: 6 },
    { x: 13, y: 9 },
  ];
  for (const pos of miasmaTiles) {
    setTile(map, pos, { kind: 'miasma', miasmaIntensity: 1 });
  }

  return map;
}
