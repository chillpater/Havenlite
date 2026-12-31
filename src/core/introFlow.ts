import {
  INTRO_VILLAGERS,
  STARTER_ITEMS,
  STARTER_WEAPONS,
  type IntroVillagerTemplate,
} from '../data/introVillage';
import type { BuildingId, Hero, ItemInstance, VillageState } from './types';

export interface IntroMusterChoice {
  villagerId: string;
  weaponId: string;
  itemId: string;
}

export interface IntroBattleResult {
  survivingHeroIds: string[];
  rescuedNpcIds: string[];
  lostVillagerIds: string[];
}

export interface StartingVillageBonus {
  bonusGold: number;
  bonusWood: number;
  bonusIron: number;
  bonusHerbs: number;
  startingFoodRations: number;
  survivorCount: number;
}

/**
 * Computes the permanent starting village bonus from villagers who survived
 * or were rescued during the opening Oakhaven defense battle (T3.4).
 */
export function computeStartingVillageBonus(result: IntroBattleResult): StartingVillageBonus {
  const heroSurvivors = result.survivingHeroIds.length;
  const npcSurvivors = result.rescuedNpcIds.length;
  const survivorCount = heroSurvivors + npcSurvivors;

  return {
    bonusGold: 40 + survivorCount * 15,
    bonusWood: 10 + npcSurvivors * 4,
    bonusIron: 6 + heroSurvivors * 3,
    bonusHerbs: 4 + npcSurvivors * 2,
    startingFoodRations: 6 + Math.floor(survivorCount / 2),
    survivorCount,
  };
}

function makeStarterItemInstance(
  optionId: string,
  slot: 'weapon' | 'consumable',
  uid: string,
): ItemInstance | null {
  const list = slot === 'weapon' ? STARTER_WEAPONS : STARTER_ITEMS;
  const opt = list.find((o) => o.id === optionId);
  if (!opt || opt.id === 'none' || opt.id === 'unarmed') return null;

  const instance: ItemInstance = {
    instanceId: uid,
    templateId: opt.id,
    name: opt.name,
    slot,
    rarity: 'common',
    source: 'starter',
  };
  if (opt.itemTreeId) {
    instance.itemTreeId = opt.itemTreeId;
  }
  if (slot === 'consumable') {
    instance.charges = 2;
  }
  return instance;
}

export function createHeroFromVillager(
  tpl: IntroVillagerTemplate,
  choice: IntroMusterChoice | undefined,
): Hero {
  const weapon = choice
    ? makeStarterItemInstance(choice.weaponId, 'weapon', `start-w-${tpl.id}`)
    : null;
  const consumable = choice
    ? makeStarterItemInstance(choice.itemId, 'consumable', `start-i-${tpl.id}`)
    : null;

  return {
    id: `hero-${tpl.id}`,
    name: tpl.name,
    race: 'human',
    status: 'active',
    level: 1, // Survivors of the intro battle level up to Level 1
    xp: 0,
    unspentSkillPoints: 1,
    baseStats: { ...tpl.baseStats },
    currentHp: tpl.maxHp,
    maxHp: tpl.maxHp,
    equipment: {
      weapon,
      armor: null,
      trinket: null,
      consumable,
    },
    skillProgress: {
      nodeRanks: {},
      battleUnlockedItemTrees: weapon?.itemTreeId ? [weapon.itemTreeId] : [],
      scrollUnlockedMagicTrees: [],
    },
    personalBag: {
      capacity: 4,
      loot: { gold: 0, materials: {}, items: [] },
    },
    expeditionsCompleted: 0,
    kills: 0,
  };
}

/**
 * Transitions a completed intro village defense battle into the initial VillageState,
 * granting starting bonuses for every surviving villager and leveling surviving defenders to Lv 1.
 */
export function buildInitialVillageFromIntro(
  musterChoices: readonly IntroMusterChoice[],
  result: IntroBattleResult,
): { village: VillageState; bonus: StartingVillageBonus } {
  const bonus = computeStartingVillageBonus(result);
  const choiceById = new Map(musterChoices.map((c) => [c.villagerId, c]));

  const roster: Hero[] = [];
  for (const villagerId of result.survivingHeroIds) {
    const tpl = INTRO_VILLAGERS.find((v) => v.id === villagerId);
    if (!tpl) continue;
    roster.push(createHeroFromVillager(tpl, choiceById.get(villagerId)));
  }

  const buildingLevels: Record<BuildingId, number> = {
    smithy: 1,
    barracks: 1,
    training_yard: 0,
    apothecary: 1,
    magic_tower: 0,
    workshop: 1,
    granary: 1,
  };

  const village: VillageState = {
    gold: bonus.bonusGold,
    materials: {
      wood: bonus.bonusWood,
      iron: bonus.bonusIron,
      herbs: bonus.bonusHerbs,
    },
    buildingLevels,
    barracksLegacyXp: 0,
    recruitStartingLevel: 0,
    unlockedItemTrees: [],
    unlockedMagicTrees: [],
    unlockedRaces: ['human'],
    retirementUnlocked: false,
    magicTowerRetirementUnlocked: false,
    miasmaPressure: 0,
    raidDebuffActive: false,
    stash: [],
    roster,
    memorial: result.lostVillagerIds.map((id) => {
      const tpl = INTRO_VILLAGERS.find((v) => v.id === id);
      return {
        heroId: `hero-${id}`,
        name: tpl?.name ?? id,
        race: 'human',
        level: 0,
        outcome: 'fallen',
        floorOfDeath: 0,
      };
    }),
  };

  return { village, bonus };
}
