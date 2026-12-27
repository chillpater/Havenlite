import { getItemTemplate } from '../data/items';
import type {
  EquipmentSlot,
  Hero,
  HeroStats,
  LootBundle,
  PersonalBag,
  VillageState,
  WorkshopCart,
} from './types';

/** Computes effective hero stats (baseStats + all equipped gear statBonuses). */
export function computeEffectiveHeroStats(hero: Hero): HeroStats {
  const totals: HeroStats = { ...hero.baseStats };
  const slots: EquipmentSlot[] = ['weapon', 'armor', 'trinket', 'consumable'];
  for (const slot of slots) {
    const item = hero.equipment[slot];
    if (!item?.statBonuses) continue;
    for (const [k, v] of Object.entries(item.statBonuses)) {
      const key = k as keyof HeroStats;
      if (v !== undefined) {
        totals[key] = (totals[key] ?? 0) + v;
      }
    }
  }
  return totals;
}

/**
 * Equips an item from `village.stash` onto `hero`.
 * Strictly enforced to only work while `inVillage === true` (GAME_DESIGN.md §5).
 */
export function equipItemInVillage(
  hero: Hero,
  village: VillageState,
  itemInstanceId: string,
  context: { inVillage: boolean },
): { hero: Hero; village: VillageState } {
  if (!context.inVillage) {
    throw new Error('Equipment can only be changed while in the village.');
  }

  const item = village.stash.find((i) => i.instanceId === itemInstanceId);
  if (!item) {
    throw new Error(`Item ${itemInstanceId} not found in village stash.`);
  }

  const tpl = getItemTemplate(item.templateId);
  if (tpl?.exclusiveRace && tpl.exclusiveRace !== hero.race) {
    throw new Error(`${item.name} can only be equipped by ${tpl.exclusiveRace} heroes.`);
  }

  const previous = hero.equipment[item.slot];
  const nextStash = village.stash.filter((i) => i.instanceId !== itemInstanceId);
  if (previous) {
    nextStash.push(previous);
  }

  const nextHero: Hero = {
    ...hero,
    equipment: {
      ...hero.equipment,
      [item.slot]: item,
    },
  };

  return {
    hero: nextHero,
    village: {
      ...village,
      stash: nextStash,
      roster: village.roster.map((h) => (h.id === hero.id ? nextHero : h)),
    },
  };
}

/** Unequips an item from `hero` back into `village.stash` (village-only). */
export function unequipItemInVillage(
  hero: Hero,
  village: VillageState,
  slot: EquipmentSlot,
  context: { inVillage: boolean },
): { hero: Hero; village: VillageState } {
  if (!context.inVillage) {
    throw new Error('Equipment can only be changed while in the village.');
  }

  const existing = hero.equipment[slot];
  if (!existing) return { hero, village };

  const nextHero: Hero = {
    ...hero,
    equipment: {
      ...hero.equipment,
      [slot]: null,
    },
  };

  return {
    hero: nextHero,
    village: {
      ...village,
      stash: [...village.stash, existing],
      roster: village.roster.map((h) => (h.id === hero.id ? nextHero : h)),
    },
  };
}

function mergeLootWithCapacity(
  current: LootBundle,
  capacity: number,
  incoming: LootBundle,
): { merged: LootBundle; overflowItems: LootBundle['items'] } {
  const materials: Record<string, number> = { ...current.materials };
  for (const [k, v] of Object.entries(incoming.materials)) {
    materials[k] = (materials[k] ?? 0) + v;
  }
  const freeSlots = Math.max(0, capacity - current.items.length);
  const taken = incoming.items.slice(0, freeSlots);
  const overflowItems = incoming.items.slice(freeSlots);

  return {
    merged: {
      gold: current.gold + incoming.gold,
      materials,
      items: [...current.items, ...taken],
    },
    overflowItems,
  };
}

export function addLootToPersonalBag(
  bag: PersonalBag,
  incoming: LootBundle,
): { bag: PersonalBag; overflowItems: LootBundle['items'] } {
  const { merged, overflowItems } = mergeLootWithCapacity(bag.loot, bag.capacity, incoming);
  return { bag: { capacity: bag.capacity, loot: merged }, overflowItems };
}

export function addLootToWorkshopCart(
  cart: WorkshopCart,
  incoming: LootBundle,
): { cart: WorkshopCart; overflowItems: LootBundle['items'] } {
  const { merged, overflowItems } = mergeLootWithCapacity(cart.loot, cart.capacity, incoming);
  return { cart: { capacity: cart.capacity, loot: merged }, overflowItems };
}
