import type { BuildingId } from '../core/types';

export interface BuildingTierSpec {
  level: number;
  goldCost: number;
  materials: Record<string, number>;
  summary: string;
}

export interface BuildingDefinition {
  id: BuildingId;
  name: string;
  role: string;
  maxLevel: number;
  tiers: readonly BuildingTierSpec[];
}

export const BUILDING_DEFINITIONS: Readonly<Record<BuildingId, BuildingDefinition>> = {
  smithy: {
    id: 'smithy',
    name: 'Smithy',
    role: 'Craft weapons, armor, and Waystones (never surpasses top dungeon loot).',
    maxLevel: 5,
    tiers: [
      {
        level: 1,
        goldCost: 40,
        materials: { wood: 5, iron: 4 },
        summary: 'Craft Iron Spear, Knife, Waystone',
      },
      {
        level: 2,
        goldCost: 90,
        materials: { wood: 8, iron: 10 },
        summary: 'Craft Recurve Bow & Dwarven Blunderbuss',
      },
      {
        level: 3,
        goldCost: 160,
        materials: { iron: 16, miasma_shard: 4 },
        summary: 'Craft Steel Waraxe & reinforced gear',
      },
      {
        level: 4,
        goldCost: 260,
        materials: { iron: 24, miasma_shard: 8 },
        summary: 'Discount crafting costs by 15%',
      },
      {
        level: 5,
        goldCost: 400,
        materials: { iron: 36, miasma_shard: 14 },
        summary: 'Masterwork Smithy (-25% craft cost)',
      },
    ],
  },
  barracks: {
    id: 'barracks',
    name: 'Barracks',
    role: 'Retiring heroes add Legacy XP here to raise new-recruit starting level.',
    maxLevel: 5,
    tiers: [
      {
        level: 1,
        goldCost: 35,
        materials: { wood: 6 },
        summary: 'Recruit starting level cap: Lv. 2',
      },
      {
        level: 2,
        goldCost: 85,
        materials: { wood: 10, iron: 6 },
        summary: 'Recruit starting level cap: Lv. 4',
      },
      {
        level: 3,
        goldCost: 150,
        materials: { wood: 14, iron: 12 },
        summary: 'Recruit starting level cap: Lv. 6',
      },
      {
        level: 4,
        goldCost: 240,
        materials: { iron: 20, miasma_shard: 5 },
        summary: 'Recruit starting level cap: Lv. 8',
      },
      {
        level: 5,
        goldCost: 360,
        materials: { iron: 28, miasma_shard: 10 },
        summary: 'Recruit starting level cap: Lv. 10',
      },
    ],
  },
  training_yard: {
    id: 'training_yard',
    name: 'Training Yard',
    role: 'Retire heroes with 5+ pts in an Item Skill Tree to unlock it permanently.',
    maxLevel: 3,
    tiers: [
      {
        level: 1,
        goldCost: 60,
        materials: { wood: 10, iron: 4 },
        summary: 'Enables Item Tree retirement unlocks',
      },
      {
        level: 2,
        goldCost: 140,
        materials: { wood: 16, iron: 10 },
        summary: '+10% XP for melee/ranged training',
      },
      {
        level: 3,
        goldCost: 250,
        materials: { iron: 18, miasma_shard: 6 },
        summary: '+20% XP for melee/ranged training',
      },
    ],
  },
  apothecary: {
    id: 'apothecary',
    name: 'Apothecary',
    role: 'Craft healing poultices, smoke herbs, and dungeon consumables.',
    maxLevel: 4,
    tiers: [
      {
        level: 1,
        goldCost: 35,
        materials: { wood: 4, herbs: 6 },
        summary: 'Craft Poultices & Smoke Herbs',
      },
      {
        level: 2,
        goldCost: 80,
        materials: { herbs: 12, iron: 4 },
        summary: '+1 charge on crafted consumables',
      },
      {
        level: 3,
        goldCost: 150,
        materials: { herbs: 20, miasma_shard: 4 },
        summary: '+25% poultice heal potency',
      },
      {
        level: 4,
        goldCost: 240,
        materials: { herbs: 30, miasma_shard: 8 },
        summary: 'Master Apothecary (+50% heal potency)',
      },
    ],
  },
  magic_tower: {
    id: 'magic_tower',
    name: 'Magic Tower',
    role: 'Enables Magic Skill Trees (via scrolls) & 5-pt magic tree retirements.',
    maxLevel: 3,
    tiers: [
      {
        level: 1,
        goldCost: 80,
        materials: { wood: 8, miasma_shard: 3 },
        summary: 'Enables Magic Skill Trees & retirements',
      },
      {
        level: 2,
        goldCost: 170,
        materials: { iron: 10, miasma_shard: 8 },
        summary: '+10% spell & summon potency',
      },
      {
        level: 3,
        goldCost: 300,
        materials: { iron: 16, miasma_shard: 15 },
        summary: '+20% spell & summon potency',
      },
    ],
  },
  guildhall: {
    id: 'guildhall',
    name: 'Guildhall',
    role: 'Unlocks Dwarf (Lv.1) and Elf (Lv.2) hero races and expands roster size.',
    maxLevel: 3,
    tiers: [
      {
        level: 1,
        goldCost: 75,
        materials: { wood: 10, iron: 6 },
        summary: 'Unlocks Dwarf recruits (Blunderbuss)',
      },
      {
        level: 2,
        goldCost: 160,
        materials: { wood: 14, iron: 10, herbs: 8 },
        summary: 'Unlocks Elf recruits (Animal Summoning)',
      },
      {
        level: 3,
        goldCost: 280,
        materials: { iron: 18, miasma_shard: 8 },
        summary: 'Expanded Guild Roster (+4 max heroes)',
      },
    ],
  },
  workshop: {
    id: 'workshop',
    name: 'Workshop',
    role: 'Expands hero backpacks and the shared squad Cart for hauling dungeon loot.',
    maxLevel: 5,
    tiers: [
      {
        level: 1,
        goldCost: 40,
        materials: { wood: 8 },
        summary: 'Personal Bag: 4 · Squad Cart: 6',
      },
      {
        level: 2,
        goldCost: 95,
        materials: { wood: 14, iron: 6 },
        summary: 'Personal Bag: 5 · Squad Cart: 8',
      },
      {
        level: 3,
        goldCost: 170,
        materials: { wood: 20, iron: 12 },
        summary: 'Personal Bag: 6 · Squad Cart: 10',
      },
      {
        level: 4,
        goldCost: 260,
        materials: { wood: 28, iron: 18 },
        summary: 'Personal Bag: 8 · Squad Cart: 12',
      },
      {
        level: 5,
        goldCost: 380,
        materials: { wood: 36, iron: 26, miasma_shard: 6 },
        summary: 'Personal Bag: 10 · Squad Cart: 16',
      },
    ],
  },
  granary: {
    id: 'granary',
    name: 'Granary',
    role: 'Increases food ration supply so squads can delve more floors per expedition.',
    maxLevel: 5,
    tiers: [
      {
        level: 1,
        goldCost: 35,
        materials: { wood: 6, herbs: 4 },
        summary: 'Max Expedition Rations: 8',
      },
      {
        level: 2,
        goldCost: 85,
        materials: { wood: 12, herbs: 8 },
        summary: 'Max Expedition Rations: 12',
      },
      {
        level: 3,
        goldCost: 150,
        materials: { wood: 18, herbs: 14 },
        summary: 'Max Expedition Rations: 16',
      },
      {
        level: 4,
        goldCost: 240,
        materials: { wood: 24, herbs: 20 },
        summary: 'Max Expedition Rations: 20',
      },
      {
        level: 5,
        goldCost: 350,
        materials: { wood: 32, herbs: 28 },
        summary: 'Max Expedition Rations: 26',
      },
    ],
  },
};

export const BUILDING_ORDER: readonly BuildingId[] = [
  'smithy',
  'barracks',
  'training_yard',
  'apothecary',
  'magic_tower',
  'guildhall',
  'workshop',
  'granary',
];
