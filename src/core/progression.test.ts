import { describe, expect, it } from 'vitest';
import {
  canInvestSkillNode,
  getPointsInvestedInTree,
  getRetirementUnlockableTrees,
  grantHeroXp,
  investSkillPoint,
  isTreeUnlockedForHero,
  recordBattleItemUse,
  recordMagicScrollUse,
  validateSkillTreeGraphs,
} from './progression';
import type { Hero, RaceId, VillageState } from './types';

function makeHero(race: RaceId, unspentSkillPoints = 5): Hero {
  return {
    id: `hero-${race}`,
    name: `Test ${race}`,
    race,
    status: 'active',
    level: 1,
    xp: 0,
    unspentSkillPoints,
    baseStats: { vitality: 5, might: 5, agility: 5, intellect: 5, resolve: 5, perception: 5 },
    currentHp: 24,
    maxHp: 24,
    equipment: { weapon: null, armor: null, trinket: null, consumable: null },
    skillProgress: {
      nodeRanks: {},
      battleUnlockedItemTrees: [],
      scrollUnlockedMagicTrees: [],
    },
    personalBag: { capacity: 4, loot: { gold: 0, materials: {}, items: [] } },
    expeditionsCompleted: 0,
    kills: 0,
  };
}

function makeVillage(overrides?: Partial<VillageState>): VillageState {
  return {
    gold: 100,
    materials: {},
    buildingLevels: {
      smithy: 1,
      barracks: 1,
      training_yard: 1,
      apothecary: 1,
      magic_tower: 0,
      guildhall: 0,
      workshop: 1,
      granary: 1,
    },
    barracksLegacyXp: 0,
    recruitStartingLevel: 0,
    unlockedItemTrees: [],
    unlockedMagicTrees: [],
    unlockedRaces: ['human'],
    miasmaPressure: 0,
    raidDebuffActive: false,
    stash: [],
    roster: [],
    memorial: [],
    ...overrides,
  };
}

describe('classless skill tree engine and unlock rules', () => {
  it('validates all 15 skill tree graphs with zero broken prerequisites or cycles', () => {
    expect(validateSkillTreeGraphs()).toEqual([]);
  });

  it('keeps all 6 Stat nodes open from Level 0 and boosts stats & HP on investment', () => {
    const village = makeVillage();
    const hero = makeHero('human', 2);

    expect(isTreeUnlockedForHero(hero, village, 'stats')).toBe(true);
    const updated = investSkillPoint(hero, village, 'stat_vitality');
    expect(updated.baseStats.vitality).toBe(6);
    expect(updated.maxHp).toBe(27);
    expect(updated.unspentSkillPoints).toBe(1);
  });

  it('locks item trees until battle use or Training Yard 5-pt retirement bypass', () => {
    const village = makeVillage();
    let hero = makeHero('human', 6);

    expect(isTreeUnlockedForHero(hero, village, 'polearm')).toBe(false);
    expect(canInvestSkillNode(hero, village, 'polearm_basics').canInvest).toBe(false);

    // Unlock via battle use and invest 5 points
    hero = recordBattleItemUse(hero, 'polearm');
    expect(isTreeUnlockedForHero(hero, village, 'polearm')).toBe(true);
    for (let i = 0; i < 5; i++) {
      hero = investSkillPoint(hero, village, 'polearm_basics');
    }
    expect(getPointsInvestedInTree(hero, 'polearm')).toBe(5);
    expect(getRetirementUnlockableTrees(hero, 'item')).toContain('polearm');

    // Once unlocked globally in Training Yard, a fresh hero can access it immediately
    const unlockedVillage = makeVillage({ unlockedItemTrees: ['polearm'] });
    const freshHero = makeHero('human', 1);
    expect(isTreeUnlockedForHero(freshHero, unlockedVillage, 'polearm')).toBe(true);
  });

  it('gates magic trees behind Magic Tower + scroll use and enforces racial exclusives', () => {
    const noTower = makeVillage();
    const withTower = makeVillage({
      buildingLevels: { ...noTower.buildingLevels, magic_tower: 1 },
    });

    const human = makeHero('human', 3);
    const dwarf = makeHero('dwarf', 3);
    const elf = makeHero('elf', 3);

    // Scroll does nothing without Magic Tower
    expect(
      isTreeUnlockedForHero(recordMagicScrollUse(human, noTower, 'fire'), noTower, 'fire'),
    ).toBe(false);

    // With Magic Tower + scroll, Fire unlocks
    const fireHuman = recordMagicScrollUse(human, withTower, 'fire');
    expect(isTreeUnlockedForHero(fireHuman, withTower, 'fire')).toBe(true);

    // Dwarf-only Blunderbuss & Elf-only Animal Summoning enforced
    expect(
      isTreeUnlockedForHero(recordBattleItemUse(human, 'blunderbuss'), withTower, 'blunderbuss'),
    ).toBe(false);
    expect(
      isTreeUnlockedForHero(recordBattleItemUse(dwarf, 'blunderbuss'), withTower, 'blunderbuss'),
    ).toBe(true);
    expect(
      isTreeUnlockedForHero(
        recordMagicScrollUse(dwarf, withTower, 'animal_summoning'),
        withTower,
        'animal_summoning',
      ),
    ).toBe(false);
    expect(
      isTreeUnlockedForHero(
        recordMagicScrollUse(elf, withTower, 'animal_summoning'),
        withTower,
        'animal_summoning',
      ),
    ).toBe(true);
  });

  it('awards 1 Skill Point per level-up with Human +10% XP trait', () => {
    const human = makeHero('human', 0);
    const leveled = grantHeroXp(human, 150); // 150 * 1.1 = 165 >= 160 needed for Lv 1->2
    expect(leveled.levelsGained).toBe(1);
    expect(leveled.hero.level).toBe(2);
    expect(leveled.hero.unspentSkillPoints).toBe(1);
  });
});
