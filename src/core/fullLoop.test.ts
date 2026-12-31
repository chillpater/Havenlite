import { describe, expect, it } from 'vitest';
import { MemoryStorageBackend, SaveManager } from '../storage/saveManager';
import { createLockedPlaythroughConfig, validateMusterBudget } from './difficulty';
import { spawnFloorEncounter } from './encounters';
import { advanceToNextFloor, finalizeExpeditionToVillage } from './expedition';
import { buildInitialVillageFromIntro } from './introFlow';
import { equipItemInVillage } from './inventory';
import { applyDelveMiasmaRelief } from './miasmaClock';
import { generateDungeonFloor } from './procgen';
import { grantHeroXp, investSkillPoint, recordBattleItemUse } from './progression';
import { retireHero } from './retirement';
import { SeededRng } from './rng';
import { SAVE_SCHEMA_VERSION, type ExpeditionState, type SaveFile } from './types';
import {
  craftItemInVillage,
  recruitBaselineHero,
  rescueDungeonCaptive,
  unlockVillageRetirement,
  upgradeBuilding,
} from './village';

describe('end-to-end full playthrough integration smoke test', () => {
  it('completes Muster -> Intro -> Village Upgrade/Craft -> Dungeon Delve -> Retirement -> Ironman Save/Resume', () => {
    const rng = new SeededRng(20261227);
    const saves = new SaveManager(new MemoryStorageBackend());

    // 1. Lock Normal Story playthrough & validate 80-pt Muster
    const config = createLockedPlaythroughConfig('story', 'normal');
    expect(
      validateMusterBudget(config.difficulty, [
        { villagerId: 'bram', weaponCost: 6, itemCost: 4 },
        { villagerId: 'lyra', weaponCost: 6, itemCost: 4 },
        { villagerId: 'torin', weaponCost: 6, itemCost: 4 },
        { villagerId: 'maren', weaponCost: 6, itemCost: 4 },
      ]).valid,
    ).toBe(true);

    // 2. Complete Oakhaven intro battle -> initial Village
    let { village } = buildInitialVillageFromIntro(
      [{ villagerId: 'bram', weaponId: 'pitchfork', itemId: 'poultice' }],
      { survivingHeroIds: ['bram'], rescuedNpcIds: ['hilda', 'pip'], lostVillagerIds: [] },
    );
    expect(village.retirementUnlocked).toBe(false);

    // Seed village materials for upgrade + Waystone crafting smoke test
    village = {
      ...village,
      gold: 400,
      materials: { wood: 40, iron: 30, herbs: 20, miasma_shard: 10 },
    };

    // 3. Upgrade Training Yard, craft Waystone, equip on Bram in village
    village = upgradeBuilding(village, 'training_yard');
    const crafted = craftItemInVillage(village, 'waystone', 'ws-01');
    village = crafted.village;

    const bram = village.roster[0];
    expect(bram).toBeDefined();
    if (!bram) return;
    const equipped = equipItemInVillage(bram, village, 'ws-01', { inVillage: true });
    village = equipped.village;

    // 4. Generate Floor 1 procedurally, spawn encounter, descend to Floor 2, extract back to village
    const floor1 = generateDungeonFloor(1, rng);
    const enc1 = spawnFloorEncounter(1, config.difficulty, config.mode, floor1.enemySpawns, rng);
    expect(enc1.units.length).toBeGreaterThan(0);

    const exp: ExpeditionState = {
      currentFloor: 1,
      foodRations: 8,
      maxFoodRations: 8,
      squadHeroIds: [equipped.hero.id],
      stagedAtStairsHeroIds: [],
      extractedHeroIds: [],
      fallenHeroIds: [],
      cart: { capacity: 6, loot: { gold: 65, materials: { iron: 5 }, items: [] } },
      map: floor1.map,
      combat: {
        turnNumber: 1,
        activeUnitId: equipped.hero.id,
        units: [],
        missionKind: 'dungeon_floor',
      },
    };

    const descended = advanceToNextFloor(exp, [equipped.hero], config.mode, config.difficulty);
    expect(descended.kind).toBe('descended');
    if (descended.kind !== 'descended') return;

    const extracted = finalizeExpeditionToVillage(descended.expedition, descended.heroes, village);
    village = applyDelveMiasmaRelief(extracted.village, 1);
    // First successful delve with a surviving hero unlocks Retirement via the Elder
    village = unlockVillageRetirement(village).village;
    expect(extracted.extractedGold).toBe(65);

    // 5. Level hero, invest 5 pts into Polearm, retire to Training Yard, rescue & recruit Dwarf
    const survivor = village.roster[0];
    expect(survivor).toBeDefined();
    if (!survivor) return;
    let vet = grantHeroXp(survivor, 1200).hero;
    vet = recordBattleItemUse(vet, 'polearm');
    for (let i = 0; i < 5; i++) {
      vet = investSkillPoint(vet, village, 'polearm_basics');
    }
    village = { ...village, roster: [vet] };
    village = retireHero(village, vet.id, 'training_yard', { unlockTreeId: 'polearm' }).village;
    expect(village.unlockedItemTrees).toContain('polearm');

    village = rescueDungeonCaptive(village, 'dwarf', 'Thrain', 'cap-thrain').village;
    village = recruitBaselineHero(village, 'dwarf', 'Dain', 'h-dain').village;
    expect(village.roster.some((h) => h.race === 'dwarf' && h.status === 'active')).toBe(true);

    // 6. Ironman Save + JSON round-trip
    const save: SaveFile = {
      schemaVersion: SAVE_SCHEMA_VERSION,
      slotIndex: 0,
      mode: config.mode,
      difficulty: config.difficulty,
      locked: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      deepestFloorReached: 2,
      introCompleted: true,
      storyCompleted: false,
      rngState: rng.getState(),
      village,
      activeExpedition: null,
    };
    saves.saveSlot(save);
    const json = saves.exportSlotJson(0);
    const restored = saves.importSlotJson(1, json);
    expect(restored.village.unlockedItemTrees).toContain('polearm');
    expect(restored.deepestFloorReached).toBe(2);
  });
});
