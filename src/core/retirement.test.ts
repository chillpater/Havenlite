import { describe, expect, it } from 'vitest';
import { retireHero } from './retirement';
import type { Hero, VillageState } from './types';

function makeHero(id: string, level: number, nodeRanks: Record<string, number> = {}): Hero {
  return {
    id,
    name: id,
    race: 'human',
    status: 'active',
    level,
    xp: 0,
    unspentSkillPoints: 0,
    baseStats: { vitality: 5, might: 5, agility: 5, intellect: 5, resolve: 5, perception: 5 },
    currentHp: 24,
    maxHp: 24,
    equipment: { weapon: null, armor: null, trinket: null, consumable: null },
    skillProgress: { nodeRanks, battleUnlockedItemTrees: [], scrollUnlockedMagicTrees: [] },
    personalBag: { capacity: 4, loot: { gold: 0, materials: {}, items: [] } },
    expeditionsCompleted: 3,
    kills: 10,
  };
}

function makeVillage(roster: Hero[]): VillageState {
  return {
    gold: 100,
    materials: {},
    buildingLevels: {
      smithy: 1,
      barracks: 2, // cap Lv. 4
      training_yard: 1,
      apothecary: 1,
      magic_tower: 1,
      guildhall: 1,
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
    roster,
    memorial: [],
  };
}

describe('3-way hero retirement system', () => {
  it('raises new-recruit starting level via Barracks Legacy XP up to Barracks cap', () => {
    const vet = makeHero('bram', 6); // 6 * 50 = 300 Legacy XP (>= 100 + 175 -> Lv 2)
    const v = makeVillage([vet]);

    const res = retireHero(v, 'bram', 'barracks');
    expect(res.village.recruitStartingLevel).toBe(2);
    expect(res.village.roster[0]?.status).toBe('retired');
    expect(res.village.memorial).toHaveLength(1);
  });

  it('unlocks item trees at Training Yard and magic trees at Magic Tower only with 5+ invested points', () => {
    const undertrained = makeHero('novice', 4, { polearm_basics: 4 });
    const master = makeHero('spearmaster', 6, { polearm_basics: 3, polearm_power: 2 });
    const mage = makeHero('pyromancer', 6, { fire_basics: 5 });

    let v = makeVillage([undertrained, master, mage]);

    expect(() => retireHero(v, 'novice', 'training_yard', { unlockTreeId: 'polearm' })).toThrow();

    v = retireHero(v, 'spearmaster', 'training_yard', { unlockTreeId: 'polearm' }).village;
    expect(v.unlockedItemTrees).toContain('polearm');

    v = retireHero(v, 'pyromancer', 'magic_tower', { unlockTreeId: 'fire' }).village;
    expect(v.unlockedMagicTrees).toContain('fire');
  });
});
