import { BASE_MOVE_AP_COST, findPath, getTile, manhattanDistance } from './grid';
import type {
  CombatUnit,
  DungeonObject,
  GridPos,
  Hero,
  ItemInstance,
  MapState,
  PersonalBag,
} from './types';

export const SEND_SAFE_AP_COST = 10;
export const PICKUP_DOWNED_AP_COST = 20;

/**
 * Goblin (or abductor) picks up an adjacent downed villager/NPC.
 */
export function pickupDownedUnit(
  carrier: CombatUnit,
  target: CombatUnit,
  apCost = PICKUP_DOWNED_AP_COST,
): { carrier: CombatUnit; target: CombatUnit } {
  if (carrier.carryingUnitId) {
    throw new Error(`Unit ${carrier.id} is already carrying ${carrier.carryingUnitId}`);
  }
  if (!target.downed) {
    throw new Error(`Target ${target.id} is not downed`);
  }
  if (manhattanDistance(carrier.pos, target.pos) > 1) {
    throw new Error(`Target ${target.id} is not adjacent to ${carrier.id}`);
  }
  if (carrier.apRemaining < apCost) {
    throw new Error(`Insufficient AP to pick up ${target.id}`);
  }

  return {
    carrier: {
      ...carrier,
      apRemaining: carrier.apRemaining - apCost,
      apSpentThisTurn: carrier.apSpentThisTurn + apCost,
      carryingUnitId: target.id,
    },
    target: {
      ...target,
      pos: { ...carrier.pos },
    },
  };
}

/** Keeps a carried unit's tile coordinates synchronized with its carrier. */
export function syncCarriedUnitPosition(
  units: readonly CombatUnit[],
  carrierId: string,
): CombatUnit[] {
  const carrier = units.find((u) => u.id === carrierId);
  if (!carrier?.carryingUnitId) return [...units];

  return units.map((u) =>
    u.id === carrier.carryingUnitId ? { ...u, pos: { ...carrier.pos } } : u,
  );
}

/** Forces an abductor to drop their carried unit on the current tile. */
export function forceDropCarriedUnit(carrier: CombatUnit): CombatUnit {
  if (!carrier.carryingUnitId) return carrier;
  const next = { ...carrier };
  delete next.carryingUnitId;
  return next;
}

/** Returns true if the carrier has reached an `'escape'` tile while carrying a victim. */
export function isAbductionEscaped(map: MapState, carrier: CombatUnit): boolean {
  if (!carrier.carryingUnitId) return false;
  return getTile(map, carrier.pos)?.kind === 'escape';
}

/**
 * Playable hero spends 10 AP while adjacent to a cowering NPC to send them running
 * toward the village wall (`safe_zone` tiles).
 */
export function triggerNpcSendSafe(
  hero: CombatUnit,
  npc: CombatUnit,
): { hero: CombatUnit; npc: CombatUnit } {
  if (npc.faction !== 'npc' || npc.downed || npc.hp <= 0) {
    throw new Error(`Unit ${npc.id} cannot be sent to safety`);
  }
  if (manhattanDistance(hero.pos, npc.pos) > 1) {
    throw new Error(`Hero ${hero.id} must be adjacent to NPC ${npc.id}`);
  }
  if (hero.apRemaining < SEND_SAFE_AP_COST) {
    throw new Error(`Insufficient AP for Send Safe`);
  }

  return {
    hero: {
      ...hero,
      apRemaining: hero.apRemaining - SEND_SAFE_AP_COST,
      apSpentThisTurn: hero.apSpentThisTurn + SEND_SAFE_AP_COST,
    },
    npc: {
      ...npc,
      fleeingToSafety: true,
    },
  };
}

/**
 * Advances a fleeing NPC up to `maxSteps` tiles toward the nearest `safe_zone` tile.
 */
export function stepFleeingNpc(
  map: MapState,
  npc: CombatUnit,
  blockedKeys: ReadonlySet<string>,
  maxSteps = 4,
): { npc: CombatUnit; reachedSafety: boolean } {
  if (!npc.fleeingToSafety || npc.downed || npc.hp <= 0) {
    return { npc, reachedSafety: false };
  }

  const safeTiles: GridPos[] = [];
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (getTile(map, { x, y })?.kind === 'safe_zone') {
        safeTiles.push({ x, y });
      }
    }
  }

  let bestPath: GridPos[] | null = null;
  for (const goal of safeTiles) {
    const res = findPath(map, npc.pos, goal, { blockedKeys });
    if (res && (!bestPath || res.path.length < bestPath.length)) {
      bestPath = res.path;
    }
  }

  if (!bestPath || bestPath.length === 0) {
    const onSafe = getTile(map, npc.pos)?.kind === 'safe_zone';
    return { npc, reachedSafety: onSafe };
  }

  const stepIndex = Math.min(maxSteps, bestPath.length) - 1;
  const dest = bestPath[stepIndex];
  if (!dest) return { npc, reachedSafety: false };

  const updated: CombatUnit = {
    ...npc,
    pos: { ...dest },
  };
  const reachedSafety = getTile(map, dest)?.kind === 'safe_zone';
  return { npc: updated, reachedSafety };
}

/**
 * Bundles a fallen dungeon hero's equipped gear and personal bag loot into a
 * recoverable `dropped_loot` object on their tile of death.
 */
export function createFallenHeroLootDrop(
  hero: Hero,
  pos: GridPos,
  objectId: string,
): DungeonObject {
  const equippedItems: ItemInstance[] = [];
  if (hero.equipment.weapon) equippedItems.push(hero.equipment.weapon);
  if (hero.equipment.armor) equippedItems.push(hero.equipment.armor);
  if (hero.equipment.trinket) equippedItems.push(hero.equipment.trinket);
  if (hero.equipment.consumable) equippedItems.push(hero.equipment.consumable);

  return {
    id: objectId,
    kind: 'dropped_loot',
    pos: { ...pos },
    consumed: false,
    revealed: true,
    loot: {
      gold: hero.personalBag.loot.gold,
      materials: { ...hero.personalBag.loot.materials },
      items: [...equippedItems, ...hero.personalBag.loot.items],
    },
  };
}

/**
 * Transfers gold, materials, and as many items as fit within `bag.capacity` from a
 * `dropped_loot` or `chest` object into a surviving hero's personal bag.
 * Leaves overflow items on the tile if the bag fills up.
 */
export function recoverDroppedLoot(
  bag: PersonalBag,
  drop: DungeonObject,
): { bag: PersonalBag; drop: DungeonObject; recoveredItems: number } {
  if (!drop.loot || drop.consumed) {
    return { bag, drop, recoveredItems: 0 };
  }

  const mergedMaterials: Record<string, number> = { ...bag.loot.materials };
  for (const [mat, qty] of Object.entries(drop.loot.materials)) {
    mergedMaterials[mat] = (mergedMaterials[mat] ?? 0) + qty;
  }

  const freeSlots = Math.max(0, bag.capacity - bag.loot.items.length);
  const taken = drop.loot.items.slice(0, freeSlots);
  const remaining = drop.loot.items.slice(freeSlots);

  const nextBag: PersonalBag = {
    capacity: bag.capacity,
    loot: {
      gold: bag.loot.gold + drop.loot.gold,
      materials: mergedMaterials,
      items: [...bag.loot.items, ...taken],
    },
  };

  const fullyCleared = remaining.length === 0;
  const nextDrop: DungeonObject = {
    ...drop,
    consumed: fullyCleared,
    loot: {
      gold: 0,
      materials: {},
      items: remaining,
    },
  };

  return { bag: nextBag, drop: nextDrop, recoveredItems: taken.length };
}

export { BASE_MOVE_AP_COST };
