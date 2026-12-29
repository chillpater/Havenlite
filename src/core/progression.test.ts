import { describe, expect, it } from 'vitest';
import { instantiateItem } from '../data/items';
import { getMagicSpokesForRace, getMartialSpokesForRace } from '../data/skillTrees';
import {
  canInvestSkillNode,
  getAvailableActiveSkillsForHero,
  getCarryOverPassivesForHero,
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

function makeHero(race: RaceId, unspentSkillPoints = 6): Hero {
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

describe('2-hub 6-spoke skill tree engine and unlock rules', () => {
  it('validates all 15 trees (9 nodes, 5-6 actives + 3-4 passives) and 6-spoke racial hub symmetry', () => {
    expect(validateSkillTreeGraphs()).toEqual([]);

    expect(getMartialSpokesForRace('human')).toContain('bow');
    expect(getMartialSpokesForRace('dwarf')).toContain('blunderbuss');
    expect(getMartialSpokesForRace('dwarf')).not.toContain('bow');

    expect(getMagicSpokesForRace('human')).toContain('dark');
    expect(getMagicSpokesForRace('elf')).toContain('animal_summoning');
    expect(getMagicSpokesForRace('elf')).not.toContain('dark');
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

  it('enforces 1-rank pass-through, weapon-bound actives, and carry-over passives when switching weapons', () => {
    const village = makeVillage({ unlockedItemTrees: ['polearm', 'sword'] });
    let hero = makeHero('human', 5);
    hero.equipment.weapon = instantiateItem('iron_spear', 'w1');

    // Rank 1 in polearm_basics immediately unlocks child polearm_power (1-rank pass-through)
    hero = investSkillPoint(hero, village, 'polearm_basics');
    expect(canInvestSkillNode(hero, village, 'polearm_power').canInvest).toBe(true);
    hero = investSkillPoint(hero, village, 'polearm_power');

    // With spear equipped, Spear Thrust active is available
    expect(getAvailableActiveSkillsForHero(hero).some((s) => s.node.id === 'polearm_basics')).toBe(
      true,
    );

    // Switch weapon to a Sword: Polearm active disappears, but Polearm passive CARRIES OVER!
    hero = {
      ...hero,
      equipment: { ...hero.equipment, weapon: instantiateItem('shortsword', 'w2') },
    };
    expect(getAvailableActiveSkillsForHero(hero).some((s) => s.node.id === 'polearm_basics')).toBe(
      false,
    );
    const passives = getCarryOverPassivesForHero(hero);
    expect(passives.some((p) => p.node.id === 'polearm_power')).toBe(true);
  });

  it('locks item trees until battle use or Training Yard 5-pt retirement bypass', () => {
    const village = makeVillage();
    let hero = makeHero('human', 6);

    expect(isTreeUnlockedForHero(hero, village, 'polearm')).toBe(false);
    hero = recordBattleItemUse(hero, 'polearm');
    expect(isTreeUnlockedForHero(hero, village, 'polearm')).toBe(true);
    for (let i = 0; i < 5; i++) {
      hero = investSkillPoint(hero, village, 'polearm_basics');
    }
    expect(getPointsInvestedInTree(hero, 'polearm')).toBe(5);
    expect(getRetirementUnlockableTrees(hero, 'item')).toContain('polearm');
  });

  it('enforces Dwarf Blunderbuss<->Bow and Elf Animal Summoning<->Dark racial swaps', () => {
    const withTower = makeVillage({
      buildingLevels: { ...makeVillage().buildingLevels, magic_tower: 1 },
    });

    const dwarf = makeHero('dwarf', 3);
    const elf = makeHero('elf', 3);

    // Dwarf cannot unlock Bow, CAN unlock Blunderbuss
    expect(isTreeUnlockedForHero(recordBattleItemUse(dwarf, 'bow'), withTower, 'bow')).toBe(false);
    expect(
      isTreeUnlockedForHero(recordBattleItemUse(dwarf, 'blunderbuss'), withTower, 'blunderbuss'),
    ).toBe(true);

    // Elf cannot unlock Dark Magic, CAN unlock Animal Summoning
    expect(
      isTreeUnlockedForHero(recordMagicScrollUse(elf, withTower, 'dark'), withTower, 'dark'),
    ).toBe(false);
    expect(
      isTreeUnlockedForHero(
        recordMagicScrollUse(elf, withTower, 'animal_summoning'),
        withTower,
        'animal_summoning',
      ),
    ).toBe(true);

    // Human +10% XP trait
    const leveled = grantHeroXp(makeHero('human', 0), 150);
    expect(leveled.levelsGained).toBe(1);
  });
});
