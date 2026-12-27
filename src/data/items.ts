import type {
  EquipmentSlot,
  HeroStats,
  ItemInstance,
  ItemRarity,
  ItemSource,
  ItemTreeId,
  MagicTreeId,
  RaceId,
} from '../core/types';

export interface ItemTemplate {
  id: string;
  name: string;
  slot: EquipmentSlot;
  rarity: ItemRarity;
  source: ItemSource;
  /** Relative power score; crafted items are strictly capped below top dungeon/boss gear. */
  powerScore: number;
  /** Minimum Smithy/Apothecary level required to craft (if source === 'crafted'). */
  craftBuildingLevel?: number;
  craftGoldCost?: number;
  craftMaterials?: Record<string, number>;
  /** Minimum dungeon floor for drops (if source === 'dungeon'). */
  minFloor?: number;
  itemTreeId?: ItemTreeId;
  magicScrollTreeId?: MagicTreeId;
  exclusiveRace?: RaceId;
  apCost?: number;
  cooldown?: number;
  range?: number;
  baseDamage?: number;
  isWaystone?: boolean;
  charges?: number;
  statBonuses?: Partial<HeroStats>;
}

/** Maximum powerScore any Smithy-crafted item is allowed to reach (dungeon drops scale higher). */
export const MAX_CRAFTED_POWER_SCORE = 60;

export const ITEM_TEMPLATES: readonly ItemTemplate[] = [
  // --- Weapons (Starter & Crafted — powerScore <= 60) ---
  {
    id: 'pitchfork',
    name: 'Pitchfork',
    slot: 'weapon',
    rarity: 'common',
    source: 'starter',
    powerScore: 15,
    itemTreeId: 'polearm',
    apCost: 25,
    range: 2,
    baseDamage: 7,
  },
  {
    id: 'iron_spear',
    name: 'Iron Spear',
    slot: 'weapon',
    rarity: 'uncommon',
    source: 'crafted',
    powerScore: 34,
    craftBuildingLevel: 1,
    craftGoldCost: 45,
    craftMaterials: { wood: 4, iron: 6 },
    itemTreeId: 'polearm',
    apCost: 25,
    range: 2,
    baseDamage: 11,
  },
  {
    id: 'shortbow',
    name: 'Shortbow',
    slot: 'weapon',
    rarity: 'common',
    source: 'starter',
    powerScore: 15,
    itemTreeId: 'bow',
    apCost: 30,
    range: 5,
    baseDamage: 6,
  },
  {
    id: 'recurve_bow',
    name: 'Recurve Bow',
    slot: 'weapon',
    rarity: 'uncommon',
    source: 'crafted',
    powerScore: 38,
    craftBuildingLevel: 2,
    craftGoldCost: 60,
    craftMaterials: { wood: 8, iron: 3 },
    itemTreeId: 'bow',
    apCost: 28,
    range: 6,
    baseDamage: 12,
  },
  {
    id: 'hatchet',
    name: 'Hatchet',
    slot: 'weapon',
    rarity: 'common',
    source: 'starter',
    powerScore: 16,
    itemTreeId: 'heavy',
    apCost: 30,
    range: 1,
    baseDamage: 9,
  },
  {
    id: 'steel_waraxe',
    name: 'Steel Waraxe',
    slot: 'weapon',
    rarity: 'rare',
    source: 'crafted',
    powerScore: 55,
    craftBuildingLevel: 3,
    craftGoldCost: 110,
    craftMaterials: { iron: 12, miasma_shard: 4 },
    itemTreeId: 'heavy',
    apCost: 34,
    range: 1,
    baseDamage: 18,
  },
  {
    id: 'shortsword',
    name: 'Rusty Blade',
    slot: 'weapon',
    rarity: 'common',
    source: 'starter',
    powerScore: 15,
    itemTreeId: 'sword',
    apCost: 22,
    range: 1,
    baseDamage: 7,
  },
  {
    id: 'hunting_knife',
    name: 'Hunting Knife',
    slot: 'weapon',
    rarity: 'common',
    source: 'crafted',
    powerScore: 28,
    craftBuildingLevel: 1,
    craftGoldCost: 35,
    craftMaterials: { iron: 4 },
    itemTreeId: 'knife',
    apCost: 18,
    range: 1,
    baseDamage: 8,
  },
  {
    id: 'dwarf_blunderbuss',
    name: 'Dwarven Blunderbuss',
    slot: 'weapon',
    rarity: 'uncommon',
    source: 'crafted',
    powerScore: 48,
    craftBuildingLevel: 2,
    craftGoldCost: 85,
    craftMaterials: { iron: 10, wood: 4 },
    itemTreeId: 'blunderbuss',
    exclusiveRace: 'dwarf',
    apCost: 35,
    range: 4,
    baseDamage: 16,
  },

  // --- Superior Dungeon & Boss Weapons (powerScore > 60) ---
  {
    id: 'abyssal_halberd',
    name: 'Abyssal Halberd',
    slot: 'weapon',
    rarity: 'epic',
    source: 'dungeon',
    powerScore: 82,
    minFloor: 25,
    itemTreeId: 'polearm',
    apCost: 24,
    range: 2,
    baseDamage: 24,
    statBonuses: { might: 4, vitality: 2 },
  },
  {
    id: 'miasma_heart_longbow',
    name: 'Heartstring Longbow',
    slot: 'weapon',
    rarity: 'boss',
    source: 'dungeon',
    powerScore: 95,
    minFloor: 45,
    itemTreeId: 'bow',
    apCost: 26,
    range: 7,
    baseDamage: 28,
    statBonuses: { agility: 5, perception: 4 },
  },
  {
    id: 'runic_thunderbuss',
    name: 'Runic Thunderbuss',
    slot: 'weapon',
    rarity: 'boss',
    source: 'dungeon',
    powerScore: 92,
    minFloor: 40,
    itemTreeId: 'blunderbuss',
    exclusiveRace: 'dwarf',
    apCost: 32,
    range: 4,
    baseDamage: 30,
    statBonuses: { might: 4, resolve: 4 },
  },
  {
    id: 'shadowfang_dagger',
    name: 'Shadowfang Dagger',
    slot: 'weapon',
    rarity: 'epic',
    source: 'dungeon',
    powerScore: 78,
    minFloor: 20,
    itemTreeId: 'knife',
    apCost: 16,
    range: 1,
    baseDamage: 21,
    statBonuses: { agility: 5 },
  },

  // --- Armor ---
  {
    id: 'padded_tunic',
    name: 'Padded Tunic',
    slot: 'armor',
    rarity: 'common',
    source: 'crafted',
    powerScore: 22,
    craftBuildingLevel: 1,
    craftGoldCost: 30,
    craftMaterials: { wood: 2, herbs: 3 },
    statBonuses: { vitality: 2 },
  },
  {
    id: 'warden_plate',
    name: 'Warden Miasma-Plate',
    slot: 'armor',
    rarity: 'epic',
    source: 'dungeon',
    powerScore: 80,
    minFloor: 30,
    statBonuses: { vitality: 6, resolve: 5 },
  },

  // --- Trinkets (including Craftable Waystone) ---
  {
    id: 'waystone',
    name: 'Crafted Waystone',
    slot: 'trinket',
    rarity: 'uncommon',
    source: 'crafted',
    powerScore: 40,
    craftBuildingLevel: 1,
    craftGoldCost: 50,
    craftMaterials: { miasma_shard: 3, iron: 2 },
    isWaystone: true,
    apCost: 70, // High-AP emergency combat escape channel
  },
  {
    id: 'lantern_charm',
    name: 'Lantern Charm',
    slot: 'trinket',
    rarity: 'common',
    source: 'crafted',
    powerScore: 25,
    craftBuildingLevel: 1,
    craftGoldCost: 35,
    craftMaterials: { iron: 3 },
    statBonuses: { perception: 2, resolve: 2 },
  },
  {
    id: 'astral_sigil',
    name: 'Astral Sigil',
    slot: 'trinket',
    rarity: 'boss',
    source: 'dungeon',
    powerScore: 88,
    minFloor: 35,
    statBonuses: { intellect: 6, resolve: 4 },
  },

  // --- Consumables & Potions ---
  {
    id: 'poultice',
    name: 'Healing Poultice',
    slot: 'consumable',
    rarity: 'common',
    source: 'crafted',
    powerScore: 20,
    craftBuildingLevel: 1,
    craftGoldCost: 18,
    craftMaterials: { herbs: 3 },
    itemTreeId: 'potions',
    apCost: 20,
    charges: 2,
  },
  {
    id: 'smoke_herb',
    name: 'Smoke Herb',
    slot: 'consumable',
    rarity: 'common',
    source: 'crafted',
    powerScore: 22,
    craftBuildingLevel: 1,
    craftGoldCost: 20,
    craftMaterials: { herbs: 4 },
    itemTreeId: 'potions',
    apCost: 15,
    charges: 2,
  },

  // --- Magic Scrolls (unlock Magic Skill Trees in battle when Magic Tower >= 1) ---
  ...(['frost', 'fire', 'earth', 'air', 'light', 'dark', 'animal_summoning'] as const).map(
    (tree): ItemTemplate => ({
      id: `scroll_${tree}`,
      name: `Scroll of ${tree === 'animal_summoning' ? 'Animal Summoning' : tree[0]?.toUpperCase() + tree.slice(1)}`,
      slot: 'consumable',
      rarity: 'rare',
      source: 'dungeon',
      powerScore: 50,
      minFloor: tree === 'animal_summoning' ? 5 : 1,
      magicScrollTreeId: tree,
      ...(tree === 'animal_summoning' ? { exclusiveRace: 'elf' as const } : {}),
      apCost: 35,
      charges: 1,
    }),
  ),
];

export function getItemTemplate(templateId: string): ItemTemplate | undefined {
  return ITEM_TEMPLATES.find((t) => t.id === templateId);
}

/** Instantiates a concrete ItemInstance from a template ID. */
export function instantiateItem(templateId: string, instanceId: string): ItemInstance {
  const tpl = getItemTemplate(templateId);
  if (!tpl) {
    throw new Error(`Unknown item template: ${templateId}`);
  }
  const item: ItemInstance = {
    instanceId,
    templateId: tpl.id,
    name: tpl.name,
    slot: tpl.slot,
    rarity: tpl.rarity,
    source: tpl.source,
  };
  if (tpl.itemTreeId) item.itemTreeId = tpl.itemTreeId;
  if (tpl.magicScrollTreeId) item.magicScrollTreeId = tpl.magicScrollTreeId;
  if (tpl.charges !== undefined) item.charges = tpl.charges;
  if (tpl.statBonuses) item.statBonuses = { ...tpl.statBonuses };
  if (tpl.isWaystone) {
    item.waystone = {
      rememberedFloors: [],
      escapeApCost: tpl.apCost ?? 70,
    };
  }
  return item;
}
