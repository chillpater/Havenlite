import { describe, expect, it } from 'vitest';
import {
  advanceMiasmaPressure,
  applyDelveMiasmaRelief,
  resolveVillageRaidOutcome,
} from './miasmaClock';
import type { VillageState } from './types';

function makeVillage(miasmaPressure = 0): VillageState {
  return {
    gold: 100,
    materials: {},
    buildingLevels: {
      smithy: 2,
      barracks: 2,
      training_yard: 1,
      apothecary: 1,
      magic_tower: 1,
      guildhall: 1,
      workshop: 2,
      granary: 2,
    },
    barracksLegacyXp: 0,
    recruitStartingLevel: 0,
    unlockedItemTrees: [],
    unlockedMagicTrees: [],
    unlockedRaces: ['human'],
    miasmaPressure,
    raidDebuffActive: false,
    stash: [],
    roster: [],
    memorial: [],
  };
}

describe('Miasma Pressure clock and periodic Village Raids', () => {
  it('triggers a raid at 100 pressure and clears debuff without destroying buildings on loss', () => {
    const v0 = makeVillage(85);
    const adv = advanceMiasmaPressure(v0, 20);
    expect(adv.raidTriggered).toBe(true);
    expect(adv.village.miasmaPressure).toBe(100);

    // Losing a raid sets temporary output debuff without lowering any building level
    const lost = resolveVillageRaidOutcome(adv.village, false);
    expect(lost.raidDebuffActive).toBe(true);
    expect(lost.buildingLevels).toEqual(v0.buildingLevels);

    // Delving 2 floors pushes back pressure and clears the raid debuff
    const relieved = applyDelveMiasmaRelief(lost, 2);
    expect(relieved.raidDebuffActive).toBe(false);
    expect(relieved.miasmaPressure).toBe(11); // 35 - 24
  });

  it('resets pressure to 0 on raid victory', () => {
    const won = resolveVillageRaidOutcome(makeVillage(100), true);
    expect(won.miasmaPressure).toBe(0);
    expect(won.raidDebuffActive).toBe(false);
  });
});
