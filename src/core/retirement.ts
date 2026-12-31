import { getPointsInvestedInTree } from './progression';
import {
  RETIREMENT_TREE_UNLOCK_POINTS,
  type ItemTreeId,
  type MagicTreeId,
  type MemorialRecord,
  type RetirementDestination,
  type VillageState,
} from './types';
import { getBarracksStartingLevelCap } from './village';

export function legacyXpThresholdForNextStartLevel(currentStartLevel: number): number {
  return 100 + currentStartLevel * 75;
}

export interface RetireHeroOptions {
  /** Required when destination is 'training_yard' (ItemTreeId) or 'magic_tower' (MagicTreeId). */
  unlockTreeId?: ItemTreeId | MagicTreeId;
}

export interface RetireHeroResult {
  village: VillageState;
  memorialRecord: MemorialRecord;
  summary: string;
}

/**
 * 3-Way Hero Retirement System (T6.3):
 * A surviving hero retires to ONE chosen destination:
 * 1. `barracks`: adds Legacy XP (`level * 50`) to permanently raise `recruitStartingLevel` up to Barracks cap.
 * 2. `training_yard`: permanently unlocks an Item Skill Tree with 5+ invested points.
 * 3. `magic_tower`: permanently unlocks a Magic Skill Tree with 5+ invested points.
 * Unequips hero gear back to `village.stash` and records the hero in `village.memorial`.
 */
export function retireHero(
  village: VillageState,
  heroId: string,
  destination: RetirementDestination,
  options?: RetireHeroOptions,
): RetireHeroResult {
  if (village.retirementUnlocked === false) {
    throw new Error(
      'Retirement unlocks after your first successful delve when the Elder asks for help organizing Oakhaven.',
    );
  }
  if (destination === 'magic_tower' && village.magicTowerRetirementUnlocked === false) {
    throw new Error(
      'Magic Tower retirement unlocks once a hero first invests a point in a Magic Skill Tree.',
    );
  }

  const hero = village.roster.find((h) => h.id === heroId && h.status === 'active');
  if (!hero) {
    throw new Error(`Active hero ${heroId} not found.`);
  }

  let barracksLegacyXp = village.barracksLegacyXp;
  let recruitStartingLevel = village.recruitStartingLevel;
  const unlockedItemTrees = [...village.unlockedItemTrees];
  const unlockedMagicTrees = [...village.unlockedMagicTrees];
  let unlockedTreeId: ItemTreeId | MagicTreeId | undefined;
  let summary = '';

  if (destination === 'barracks') {
    const cap = getBarracksStartingLevelCap(village);
    const addedXp = Math.max(25, hero.level * 50);
    barracksLegacyXp += addedXp;

    while (
      recruitStartingLevel < cap &&
      barracksLegacyXp >= legacyXpThresholdForNextStartLevel(recruitStartingLevel)
    ) {
      barracksLegacyXp -= legacyXpThresholdForNextStartLevel(recruitStartingLevel);
      recruitStartingLevel += 1;
    }

    summary = `${hero.name} retired to the Barracks (+${addedXp} Legacy XP; recruits now start at Lv.${recruitStartingLevel}).`;
  } else if (destination === 'training_yard') {
    if (village.buildingLevels.training_yard < 1) {
      throw new Error('Training Yard must be built before retiring heroes here.');
    }
    const treeId = options?.unlockTreeId as ItemTreeId | undefined;
    if (!treeId) {
      throw new Error('Select an item skill tree to unlock at the Training Yard.');
    }
    const pts = getPointsInvestedInTree(hero, treeId);
    if (pts < RETIREMENT_TREE_UNLOCK_POINTS) {
      throw new Error(
        `Requires at least ${RETIREMENT_TREE_UNLOCK_POINTS} points in ${treeId} (has ${pts}).`,
      );
    }
    if (!unlockedItemTrees.includes(treeId)) {
      unlockedItemTrees.push(treeId);
    }
    unlockedTreeId = treeId;
    summary = `${hero.name} retired to the Training Yard, permanently unlocking the ${treeId} skill tree!`;
  } else {
    if (village.buildingLevels.magic_tower < 1) {
      throw new Error('Magic Tower must be built before retiring heroes here.');
    }
    const treeId = options?.unlockTreeId as MagicTreeId | undefined;
    if (!treeId) {
      throw new Error('Select a magic skill tree to unlock at the Magic Tower.');
    }
    const pts = getPointsInvestedInTree(hero, treeId);
    if (pts < RETIREMENT_TREE_UNLOCK_POINTS) {
      throw new Error(
        `Requires at least ${RETIREMENT_TREE_UNLOCK_POINTS} points in ${treeId} (has ${pts}).`,
      );
    }
    if (!unlockedMagicTrees.includes(treeId)) {
      unlockedMagicTrees.push(treeId);
    }
    unlockedTreeId = treeId;
    summary = `${hero.name} retired to the Magic Tower, permanently unlocking the ${treeId} magic tree!`;
  }

  // Return equipped gear to village stash
  const returnedGear = [
    hero.equipment.weapon,
    hero.equipment.armor,
    hero.equipment.trinket,
    hero.equipment.consumable,
  ].filter((item): item is NonNullable<typeof item> => item !== null);

  const memorialRecord: MemorialRecord = {
    heroId: hero.id,
    name: hero.name,
    race: hero.race,
    level: hero.level,
    outcome: 'retired',
    retirementDestination: destination,
    ...(unlockedTreeId ? { unlockedTreeId } : {}),
  };

  const nextRoster = village.roster.map((h) =>
    h.id === hero.id
      ? {
          ...h,
          status: 'retired' as const,
          equipment: { weapon: null, armor: null, trinket: null, consumable: null },
        }
      : h,
  );

  return {
    memorialRecord,
    summary,
    village: {
      ...village,
      barracksLegacyXp,
      recruitStartingLevel,
      unlockedItemTrees,
      unlockedMagicTrees,
      stash: [...village.stash, ...returnedGear],
      roster: nextRoster,
      memorial: [...village.memorial, memorialRecord],
    },
  };
}
