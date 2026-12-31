import { describe, expect, it } from 'vitest';
import type { VillageState } from './types';
import {
  craftItemInVillage,
  getGranaryMaxRations,
  getWorkshopCapacities,
  recruitBaselineHero,
  rescueDungeonCaptive,
  unlockMagicTowerRetirement,
  unlockVillageRetirement,
  upgradeBuilding,
} from './village';

function makeVillage(overrides?: Partial<VillageState>): VillageState {
  return {
    gold: 500,
    materials: { wood: 50, iron: 40, herbs: 20, miasma_shard: 10 },
    buildingLevels: {
      smithy: 1,
      barracks: 1,
      training_yard: 0,
      apothecary: 1,
      magic_tower: 0,
      workshop: 1,
      granary: 1,
    },
    barracksLegacyXp: 0,
    recruitStartingLevel: 2,
    unlockedItemTrees: [],
    unlockedMagicTrees: [],
    unlockedRaces: ['human'],
    retirementUnlocked: false,
    magicTowerRetirementUnlocked: false,
    miasmaPressure: 0,
    raidDebuffActive: false,
    stash: [],
    roster: [],
    memorial: [],
    ...overrides,
  };
}

describe('village upgrades, crafting, and free baseline recruitment', () => {
  it('unlocks Dwarf & Elf via F6-10 captive rescues, triggers Elder retirement unlocks, and upgrades Workshop', () => {
    let v = makeVillage();
    const dwarfRescue = rescueDungeonCaptive(v, 'dwarf', 'Dain', 'cap-dwarf-1');
    v = dwarfRescue.village;
    expect(dwarfRescue.raceNewlyUnlocked).toBe(true);
    expect(v.unlockedRaces).toContain('dwarf');
    expect(v.roster.some((h) => h.id === 'cap-dwarf-1')).toBe(true);

    const elfRescue = rescueDungeonCaptive(v, 'elf', 'Lyra', 'cap-elf-1');
    v = elfRescue.village;
    expect(elfRescue.raceNewlyUnlocked).toBe(true);
    expect(v.unlockedRaces).toContain('elf');

    const retUnlock = unlockVillageRetirement(v);
    expect(retUnlock.triggered).toBe(true);
    expect(retUnlock.village.retirementUnlocked).toBe(true);

    const magicUnlock = unlockMagicTowerRetirement(retUnlock.village);
    expect(magicUnlock.triggered).toBe(true);
    expect(magicUnlock.village.magicTowerRetirementUnlocked).toBe(true);

    const beforeCap = getWorkshopCapacities(magicUnlock.village);
    v = upgradeBuilding(magicUnlock.village, 'workshop');
    const afterCap = getWorkshopCapacities(v);
    expect(afterCap.cartCapacity).toBeGreaterThan(beforeCap.cartCapacity);
    expect(afterCap.personalBagCapacity).toBeGreaterThan(beforeCap.personalBagCapacity);
  });

  it('crafts Waystones and Smithy/Apothecary gear into stash and rejects dungeon-only items', () => {
    const v = makeVillage();
    const crafted = craftItemInVillage(v, 'waystone', 'ws-1');
    expect(crafted.item.waystone).toBeDefined();
    expect(crafted.village.stash).toHaveLength(1);

    expect(() => craftItemInVillage(v, 'abyssal_halberd', 'bad-1')).toThrow();
  });

  it('allows free baseline recruitment even at 0 gold, starting at Barracks recruitStartingLevel', () => {
    const broke = makeVillage({ gold: 0, materials: {} });
    const recruited = recruitBaselineHero(broke, 'human', 'Kael', 'h-kael');
    expect(recruited.hero.level).toBe(2);
    expect(recruited.hero.unspentSkillPoints).toBe(2);
    expect(recruited.village.roster).toHaveLength(1);
    expect(getGranaryMaxRations(broke)).toBe(8);
  });
});
