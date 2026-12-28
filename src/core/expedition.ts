import { getStoryTargetFloor } from './difficulty';
import type {
  CombatUnit,
  Difficulty,
  ExpeditionState,
  GameMode,
  Hero,
  VillageState,
} from './types';

export const EARLY_FULL_EXTRACT_MIASMA_PENALTY = 15;
export const RATION_DESCEND_HEAL_FRACTION = 0.18;

/** Records a cleared floor onto a hero's equipped Waystone trinket (sorted, unique). */
export function recordWaystoneFloor(hero: Hero, clearedFloor: number): Hero {
  const trinket = hero.equipment.trinket;
  if (!trinket?.waystone) return hero;
  if (trinket.waystone.rememberedFloors.includes(clearedFloor)) return hero;

  const nextFloors = [...trinket.waystone.rememberedFloors, clearedFloor].sort((a, b) => a - b);
  return {
    ...hero,
    equipment: {
      ...hero.equipment,
      trinket: {
        ...trinket,
        waystone: {
          ...trinket.waystone,
          rememberedFloors: nextFloors,
        },
      },
    },
  };
}

/** Returns all unique floor numbers the squad can jump to at delve start via equipped Waystones. */
export function getAvailableWaystoneJumpFloors(squadHeroes: readonly Hero[]): number[] {
  const floors = new Set<number>([1]);
  for (const h of squadHeroes) {
    const ws = h.equipment.trinket?.waystone;
    if (!ws) continue;
    for (const f of ws.rememberedFloors) {
      floors.add(f);
    }
  }
  return [...floors].sort((a, b) => a - b);
}

/**
 * Channels an equipped Waystone during combat (high AP cost, e.g. 70 AP) to emergency-teleport
 * the bearer safely back to town. The Waystone remains intact and preserves its remembered floors.
 */
export function channelWaystoneEscape(
  expedition: ExpeditionState,
  unit: CombatUnit,
  hero: Hero,
): { expedition: ExpeditionState; unit: CombatUnit } {
  const ws = hero.equipment.trinket?.waystone;
  if (!ws) {
    throw new Error(`${hero.name} does not have a Waystone equipped.`);
  }
  if (unit.apRemaining < ws.escapeApCost) {
    throw new Error(`Requires ${ws.escapeApCost} AP to channel Waystone escape.`);
  }

  const nextExtracted = expedition.extractedHeroIds.includes(hero.id)
    ? expedition.extractedHeroIds
    : [...expedition.extractedHeroIds, hero.id];

  return {
    expedition: {
      ...expedition,
      extractedHeroIds: nextExtracted,
    },
    unit: {
      ...unit,
      apRemaining: unit.apRemaining - ws.escapeApCost,
      apSpentThisTurn: unit.apSpentThisTurn + ws.escapeApCost,
    },
  };
}

/**
 * Individual descent via Stairs: hero leaves the current fight safely and stages at the Stairs
 * until remaining teammates also descend, extract, or fall (no simultaneous two-floor combat).
 */
export function stageHeroAtStairs(expedition: ExpeditionState, heroId: string): ExpeditionState {
  if (expedition.stagedAtStairsHeroIds.includes(heroId)) return expedition;
  return {
    ...expedition,
    stagedAtStairsHeroIds: [...expedition.stagedAtStairsHeroIds, heroId],
  };
}

/**
 * Individual extraction via Entrance: hero leaves the dungeon early.
 * Returns `earlyFullExtractMiasmaPenalty > 0` if all living squad members extracted early without clearing.
 */
export function extractHeroAtEntrance(
  expedition: ExpeditionState,
  heroId: string,
  floorCleared: boolean,
): { expedition: ExpeditionState; earlyFullExtractMiasmaPenalty: number } {
  const nextExtracted = expedition.extractedHeroIds.includes(heroId)
    ? expedition.extractedHeroIds
    : [...expedition.extractedHeroIds, heroId];

  const remainingInDungeon = expedition.squadHeroIds.filter(
    (id) =>
      !nextExtracted.includes(id) &&
      !expedition.fallenHeroIds.includes(id) &&
      !expedition.stagedAtStairsHeroIds.includes(id),
  );

  const allExtractedEarly =
    !floorCleared &&
    remainingInDungeon.length === 0 &&
    expedition.stagedAtStairsHeroIds.length === 0 &&
    nextExtracted.length > 0;

  return {
    expedition: {
      ...expedition,
      extractedHeroIds: nextExtracted,
    },
    earlyFullExtractMiasmaPenalty: allExtractedEarly ? EARLY_FULL_EXTRACT_MIASMA_PENALTY : 0,
  };
}

export type FloorAdvanceOutcome =
  | { kind: 'descended'; expedition: ExpeditionState; heroes: Hero[]; starving: boolean }
  | { kind: 'story_easy_climax'; clearedFloor: number }
  | { kind: 'story_victory_endless'; clearedFloor: number };

/**
 * Advances the squad to the next floor after clearing or staging at the Stairs:
 * - Checks Story Mode climax completion (F50 Easy -> Normal wave; F100 Normal/Hard -> Endless epilogue).
 * - Consumes 1 Granary food ration per living descending hero (~18% partial HP heal when fed, or starving if empty).
 * - Records cleared floor onto equipped Waystones.
 */
export function advanceToNextFloor(
  expedition: ExpeditionState,
  squadHeroes: readonly Hero[],
  mode: GameMode,
  difficulty: Difficulty,
): FloorAdvanceOutcome {
  const targetFloor = getStoryTargetFloor(mode, difficulty);
  if (targetFloor !== null && expedition.currentFloor >= targetFloor) {
    if (difficulty === 'easy') {
      return { kind: 'story_easy_climax', clearedFloor: expedition.currentFloor };
    }
    return { kind: 'story_victory_endless', clearedFloor: expedition.currentFloor };
  }

  const descendingIds = expedition.squadHeroIds.filter(
    (id) => !expedition.fallenHeroIds.includes(id) && !expedition.extractedHeroIds.includes(id),
  );

  const rationsNeeded = descendingIds.length;
  const hasEnoughFood = expedition.foodRations >= rationsNeeded;
  const nextRations = Math.max(0, expedition.foodRations - rationsNeeded);

  const updatedHeroes = squadHeroes.map((h) => {
    if (!descendingIds.includes(h.id)) return h;
    let updated = recordWaystoneFloor(h, expedition.currentFloor);
    if (hasEnoughFood) {
      const heal = Math.max(1, Math.round(updated.maxHp * RATION_DESCEND_HEAL_FRACTION));
      updated = {
        ...updated,
        currentHp: Math.min(updated.maxHp, updated.currentHp + heal),
      };
    }
    return updated;
  });

  return {
    kind: 'descended',
    expedition: {
      ...expedition,
      currentFloor: expedition.currentFloor + 1,
      foodRations: nextRations,
      stagedAtStairsHeroIds: [],
    },
    heroes: updatedHeroes,
    starving: !hasEnoughFood,
  };
}

/**
 * Finalizes an expedition back in the village:
 * - Only surviving heroes' personal bags are extracted (fallen heroes' bags & gear are lost unless recovered).
 * - Shared Workshop Cart loot is extracted if at least 1 hero survived; lost on a full squad wipe.
 */
export function finalizeExpeditionToVillage(
  expedition: ExpeditionState,
  squadHeroes: readonly Hero[],
  village: VillageState,
): { village: VillageState; extractedGold: number; extractedItemCount: number; fullWipe: boolean } {
  const survivors = squadHeroes.filter((h) => !expedition.fallenHeroIds.includes(h.id));
  const fullWipe = survivors.length === 0;

  let extractedGold = 0;
  const mergedMaterials: Record<string, number> = { ...village.materials };
  const extractedItems = [...village.stash];
  let extractedItemCount = 0;

  const absorbBundle = (bundle: Hero['personalBag']['loot']): void => {
    extractedGold += bundle.gold;
    for (const [mat, qty] of Object.entries(bundle.materials)) {
      mergedMaterials[mat] = (mergedMaterials[mat] ?? 0) + qty;
    }
    extractedItems.push(...bundle.items);
    extractedItemCount += bundle.items.length;
  };

  for (const hero of survivors) {
    absorbBundle(hero.personalBag.loot);
  }
  if (!fullWipe) {
    absorbBundle(expedition.cart.loot);
  }

  const survivorIds = new Set(survivors.map((h) => h.id));
  const fallenIds = new Set(expedition.fallenHeroIds);

  const nextRoster = village.roster.map((h) => {
    if (fallenIds.has(h.id)) {
      return { ...h, status: 'fallen' as const, currentHp: 0 };
    }
    if (survivorIds.has(h.id)) {
      const updated = survivors.find((s) => s.id === h.id) ?? h;
      return {
        ...updated,
        expeditionsCompleted: updated.expeditionsCompleted + 1,
        personalBag: {
          capacity: updated.personalBag.capacity,
          loot: { gold: 0, materials: {}, items: [] },
        },
      };
    }
    return h;
  });

  return {
    village: {
      ...village,
      gold: village.gold + extractedGold,
      materials: mergedMaterials,
      stash: extractedItems,
      roster: nextRoster,
    },
    extractedGold,
    extractedItemCount,
    fullWipe,
  };
}
