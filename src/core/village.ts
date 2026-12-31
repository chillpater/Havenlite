import { BUILDING_DEFINITIONS } from '../data/buildings';
import { getItemTemplate, instantiateItem, MAX_CRAFTED_POWER_SCORE } from '../data/items';
import { LAUNCH_RACES } from '../data/races';
import type { BuildingId, Hero, ItemInstance, RaceId, VillageState } from './types';

export function getWorkshopCapacities(village: VillageState): {
  personalBagCapacity: number;
  cartCapacity: number;
} {
  const lvl = village.buildingLevels.workshop;
  const bagByLevel = [4, 4, 5, 6, 8, 10];
  const cartByLevel = [4, 6, 8, 10, 12, 16];
  return {
    personalBagCapacity: bagByLevel[Math.min(5, Math.max(0, lvl))] ?? 4,
    cartCapacity: cartByLevel[Math.min(5, Math.max(0, lvl))] ?? 6,
  };
}

export function getGranaryMaxRations(village: VillageState): number {
  const lvl = village.buildingLevels.granary;
  const base = [6, 8, 12, 16, 20, 26][Math.min(5, Math.max(0, lvl))] ?? 8;
  // Temporary raid loss debuff reduces ration output by 25% until cleared by a delve
  return village.raidDebuffActive ? Math.max(4, Math.floor(base * 0.75)) : base;
}

export function getBarracksStartingLevelCap(village: VillageState): number {
  const lvl = village.buildingLevels.barracks;
  return Math.max(0, lvl * 2);
}

export function canAffordCost(
  village: VillageState,
  goldCost: number,
  materials: Record<string, number>,
): boolean {
  if (village.gold < goldCost) return false;
  for (const [mat, qty] of Object.entries(materials)) {
    if ((village.materials[mat] ?? 0) < qty) return false;
  }
  return true;
}

function deductCost(
  village: VillageState,
  goldCost: number,
  materials: Record<string, number>,
): { gold: number; materials: Record<string, number> } {
  const nextMaterials = { ...village.materials };
  for (const [mat, qty] of Object.entries(materials)) {
    nextMaterials[mat] = (nextMaterials[mat] ?? 0) - qty;
  }
  return {
    gold: village.gold - goldCost,
    materials: nextMaterials,
  };
}

/** Upgrades one of the 8 village buildings by 1 tier and applies any unlocked race rewards. */
export function upgradeBuilding(village: VillageState, buildingId: BuildingId): VillageState {
  const def = BUILDING_DEFINITIONS[buildingId];
  const currentLvl = village.buildingLevels[buildingId];
  if (currentLvl >= def.maxLevel) {
    throw new Error(`${def.name} is already at max level.`);
  }
  const nextTier = def.tiers.find((t) => t.level === currentLvl + 1);
  if (!nextTier) {
    throw new Error(`Missing tier definition for ${buildingId} level ${currentLvl + 1}`);
  }

  // Temporary raid debuff increases upgrade gold cost by 20% until a delve clears the miasma
  const effectiveGold = village.raidDebuffActive
    ? Math.ceil(nextTier.goldCost * 1.2)
    : nextTier.goldCost;

  if (!canAffordCost(village, effectiveGold, nextTier.materials)) {
    throw new Error(`Insufficient resources to upgrade ${def.name}.`);
  }

  const paid = deductCost(village, effectiveGold, nextTier.materials);
  const nextLevel = currentLvl + 1;

  const nextVillage: VillageState = {
    ...village,
    gold: paid.gold,
    materials: paid.materials,
    buildingLevels: {
      ...village.buildingLevels,
      [buildingId]: nextLevel,
    },
  };

  // Refresh active heroes' personal bag capacities when Workshop upgrades
  if (buildingId === 'workshop') {
    const { personalBagCapacity } = getWorkshopCapacities(nextVillage);
    nextVillage.roster = nextVillage.roster.map((h) => ({
      ...h,
      personalBag: { ...h.personalBag, capacity: personalBagCapacity },
    }));
  }

  return nextVillage;
}

/**
 * Crafts a Smithy or Apothecary item into `village.stash`.
 * Enforces building level, resource cost, and `powerScore <= MAX_CRAFTED_POWER_SCORE`.
 */
export function craftItemInVillage(
  village: VillageState,
  templateId: string,
  instanceId: string,
): { village: VillageState; item: ItemInstance } {
  const tpl = getItemTemplate(templateId);
  if (!tpl || tpl.source !== 'crafted') {
    throw new Error(`Item ${templateId} cannot be crafted in the village.`);
  }
  if (tpl.powerScore > MAX_CRAFTED_POWER_SCORE) {
    throw new Error(`Crafted item ${tpl.name} exceeds crafted power cap.`);
  }

  const buildingId: BuildingId = tpl.slot === 'consumable' ? 'apothecary' : 'smithy';
  const reqLevel = tpl.craftBuildingLevel ?? 1;
  if (village.buildingLevels[buildingId] < reqLevel) {
    throw new Error(`Requires ${BUILDING_DEFINITIONS[buildingId].name} Lv.${reqLevel}.`);
  }

  const goldCost = tpl.craftGoldCost ?? 25;
  const materials = tpl.craftMaterials ?? {};
  if (!canAffordCost(village, goldCost, materials)) {
    throw new Error(`Insufficient resources to craft ${tpl.name}.`);
  }

  const paid = deductCost(village, goldCost, materials);
  const item = instantiateItem(templateId, instanceId);

  return {
    item,
    village: {
      ...village,
      gold: paid.gold,
      materials: paid.materials,
      stash: [...village.stash, item],
    },
  };
}

/**
 * Recruits a **free baseline hero** (0 gold — prevents save softlocks after a full squad wipe).
 * Managed in the Barracks; starts at `village.recruitStartingLevel` (boosted by Barracks Legacy
 * retirements) with matching unspent Skill Points and Workshop-scaled personal bag capacity.
 */
export function recruitBaselineHero(
  village: VillageState,
  race: RaceId,
  name: string,
  heroId: string,
): { village: VillageState; hero: Hero } {
  if (!village.unlockedRaces.includes(race)) {
    throw new Error(`Race ${race} is not unlocked yet (rescue a ${race} captive on Floors 6–10).`);
  }

  const raceDef = LAUNCH_RACES[race];
  const startLevel = village.recruitStartingLevel;
  const { personalBagCapacity } = getWorkshopCapacities(village);

  const hero: Hero = {
    id: heroId,
    name,
    race,
    status: 'active',
    level: startLevel,
    xp: 0,
    unspentSkillPoints: startLevel,
    baseStats: { ...raceDef.startingStats },
    currentHp: raceDef.baseMaxHp,
    maxHp: raceDef.baseMaxHp,
    equipment: { weapon: null, armor: null, trinket: null, consumable: null },
    skillProgress: {
      nodeRanks: {},
      battleUnlockedItemTrees: [],
      scrollUnlockedMagicTrees: [],
    },
    personalBag: {
      capacity: personalBagCapacity,
      loot: { gold: 0, materials: {}, items: [] },
    },
    expeditionsCompleted: 0,
    kills: 0,
  };

  return {
    hero,
    village: {
      ...village,
      roster: [...village.roster, hero],
    },
  };
}

/**
 * Completes a Floors 6–10 Dwarf/Elf captive rescue when the freed captive returns safely to
 * Oakhaven: unlocks their race for Barracks recruitment AND adds them to the village roster.
 */
export function rescueDungeonCaptive(
  village: VillageState,
  race: Exclude<RaceId, 'human'>,
  name: string,
  heroId: string,
): { village: VillageState; hero: Hero; raceNewlyUnlocked: boolean } {
  const raceNewlyUnlocked = !village.unlockedRaces.includes(race);
  const unlockedVillage: VillageState = raceNewlyUnlocked
    ? { ...village, unlockedRaces: [...village.unlockedRaces, race] }
    : village;
  const recruited = recruitBaselineHero(unlockedVillage, race, name, heroId);
  return {
    ...recruited,
    raceNewlyUnlocked,
  };
}

/**
 * Story unlock: triggered on the first successful delve where at least one hero returns.
 * The Village Elder asks for someone to help organize Oakhaven's defenses, opening Retirement.
 */
export function unlockVillageRetirement(village: VillageState): {
  village: VillageState;
  triggered: boolean;
  elderMessage: string | null;
} {
  if (village.retirementUnlocked) {
    return { village, triggered: false, elderMessage: null };
  }
  return {
    village: { ...village, retirementUnlocked: true },
    triggered: true,
    elderMessage:
      'Elder: "You made it back! We need someone with real dungeon experience to help organize Oakhaven\'s defenses." (Hero Retirement unlocked)',
  };
}

/**
 * Story unlock: triggered the first time any hero invests a skill point in a Magic Skill Tree.
 * The Village Elder asks them to stay and teach others, opening Magic Tower retirement.
 */
export function unlockMagicTowerRetirement(village: VillageState): {
  village: VillageState;
  triggered: boolean;
  elderMessage: string | null;
} {
  if (village.magicTowerRetirementUnlocked) {
    return { village, triggered: false, elderMessage: null };
  }
  return {
    village: { ...village, magicTowerRetirementUnlocked: true },
    triggered: true,
    elderMessage:
      'Elder: "You have touched the old arcane arts. When you are ready, stay at the Magic Tower and pass that knowledge to the next generation." (Magic Tower Retirement unlocked)',
  };
}
