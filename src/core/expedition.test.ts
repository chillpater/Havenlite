import { describe, expect, it } from 'vitest';
import { instantiateItem } from '../data/items';
import {
  advanceToNextFloor,
  channelWaystoneEscape,
  EARLY_FULL_EXTRACT_MIASMA_PENALTY,
  extractHeroAtEntrance,
  finalizeExpeditionToVillage,
  getAvailableWaystoneJumpFloors,
  recordWaystoneFloor,
  stageHeroAtStairs,
} from './expedition';
import { createEmptyMap } from './grid';
import {
  MAX_AP_PER_TURN,
  type CombatUnit,
  type ExpeditionState,
  type Hero,
  type VillageState,
} from './types';

function makeHero(id: string, withWaystone = false): Hero {
  return {
    id,
    name: id,
    race: 'human',
    status: 'active',
    level: 2,
    xp: 0,
    unspentSkillPoints: 0,
    baseStats: { vitality: 5, might: 5, agility: 5, intellect: 5, resolve: 5, perception: 5 },
    currentHp: 15,
    maxHp: 30,
    equipment: {
      weapon: null,
      armor: null,
      trinket: withWaystone ? instantiateItem('waystone', `ws-${id}`) : null,
      consumable: null,
    },
    skillProgress: { nodeRanks: {}, battleUnlockedItemTrees: [], scrollUnlockedMagicTrees: [] },
    personalBag: {
      capacity: 4,
      loot: { gold: 25, materials: { iron: 2 }, items: [] },
    },
    expeditionsCompleted: 0,
    kills: 0,
  };
}

function makeExpedition(
  floor: number,
  foodRations: number,
  squadHeroIds: string[],
): ExpeditionState {
  return {
    currentFloor: floor,
    foodRations,
    maxFoodRations: foodRations,
    squadHeroIds,
    stagedAtStairsHeroIds: [],
    extractedHeroIds: [],
    fallenHeroIds: [],
    cart: {
      capacity: 6,
      loot: { gold: 50, materials: { wood: 4 }, items: [instantiateItem('iron_spear', 'cart-1')] },
    },
    map: createEmptyMap(8, 8),
    combat: {
      turnNumber: 1,
      activeUnitId: squadHeroIds[0] ?? 'h1',
      units: [],
      missionKind: 'dungeon_floor',
    },
  };
}

function makeVillage(roster: Hero[]): VillageState {
  return {
    gold: 100,
    materials: {},
    buildingLevels: {
      smithy: 1,
      barracks: 1,
      training_yard: 0,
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
    roster,
    memorial: [],
  };
}

describe('expedition flow, Waystones, Stairs staging, and Story climaxes', () => {
  it('records cleared floors on equipped Waystone and channels intact emergency combat escape', () => {
    let hero = makeHero('h1', true);
    hero = recordWaystoneFloor(hero, 5);
    hero = recordWaystoneFloor(hero, 12);
    expect(getAvailableWaystoneJumpFloors([hero])).toEqual([1, 5, 12]);

    const exp = makeExpedition(12, 4, ['h1']);
    const unit: CombatUnit = {
      id: 'u1',
      sourceHeroId: 'h1',
      name: 'h1',
      faction: 'player',
      pos: { x: 2, y: 2 },
      hp: 8,
      maxHp: 30,
      ct: 0,
      apRemaining: MAX_AP_PER_TURN,
      apSpentThisTurn: 0,
      cooldowns: {},
      statuses: [],
      reaction: null,
      downed: false,
    };

    const escaped = channelWaystoneEscape(exp, unit, hero);
    expect(escaped.expedition.extractedHeroIds).toContain('h1');
    expect(escaped.unit.apRemaining).toBe(30); // 100 - 70 AP
    // Waystone remains equipped with remembered floors intact
    expect(hero.equipment.trinket?.waystone?.rememberedFloors).toEqual([5, 12]);
  });

  it('consumes Granary rations with partial HP heal, stages at Stairs, and spikes Miasma on early full extract', () => {
    const h1 = makeHero('h1', true);
    const h2 = makeHero('h2', false);
    let exp = makeExpedition(3, 4, ['h1', 'h2']);

    // Stage h1 at Stairs
    exp = stageHeroAtStairs(exp, 'h1');
    expect(exp.stagedAtStairsHeroIds).toEqual(['h1']);

    // Descend consumes 2 rations and heals ~18% HP + records floor 3 on h1's Waystone
    const descended = advanceToNextFloor(exp, [h1, h2], 'story', 'normal');
    expect(descended.kind).toBe('descended');
    if (descended.kind === 'descended') {
      expect(descended.expedition.currentFloor).toBe(4);
      expect(descended.expedition.foodRations).toBe(2);
      expect(descended.starving).toBe(false);
      expect(descended.heroes[0]?.currentHp).toBeGreaterThan(15);
      expect(descended.heroes[0]?.equipment.trinket?.waystone?.rememberedFloors).toContain(3);
    }

    // Early full-squad extract without clearing triggers Miasma pressure spike
    const freshExp = makeExpedition(4, 2, ['h1', 'h2']);
    const r1 = extractHeroAtEntrance(freshExp, 'h1', false);
    expect(r1.earlyFullExtractMiasmaPenalty).toBe(0);
    const r2 = extractHeroAtEntrance(r1.expedition, 'h2', false);
    expect(r2.earlyFullExtractMiasmaPenalty).toBe(EARLY_FULL_EXTRACT_MIASMA_PENALTY);
  });

  it('triggers Easy F50 climax and Normal/Hard F100 climax at exact Story floors', () => {
    const h1 = makeHero('h1');
    const easy50 = advanceToNextFloor(makeExpedition(50, 4, ['h1']), [h1], 'story', 'easy');
    expect(easy50.kind).toBe('story_easy_climax');

    const normal100 = advanceToNextFloor(makeExpedition(100, 4, ['h1']), [h1], 'story', 'normal');
    expect(normal100.kind).toBe('story_victory_endless');

    // Endless Mode continues past Floor 100
    const endless100 = advanceToNextFloor(
      makeExpedition(100, 4, ['h1']),
      [h1],
      'endless',
      'normal',
    );
    expect(endless100.kind).toBe('descended');
  });

  it('extracts survivor bags + Cart on partial survival, and loses everything on full wipe', () => {
    const h1 = makeHero('h1');
    const h2 = makeHero('h2');
    const village = makeVillage([h1, h2]);

    // Partial survival (h2 fell): h1 bag (25g) + Cart (50g, 1 item) extracted
    const partialExp: ExpeditionState = {
      ...makeExpedition(5, 2, ['h1', 'h2']),
      fallenHeroIds: ['h2'],
    };
    const partial = finalizeExpeditionToVillage(partialExp, [h1, h2], village);
    expect(partial.fullWipe).toBe(false);
    expect(partial.extractedGold).toBe(75);
    expect(partial.extractedItemCount).toBe(1);

    // Full wipe: 0 gold, 0 items extracted
    const wipeExp: ExpeditionState = {
      ...makeExpedition(5, 2, ['h1', 'h2']),
      fallenHeroIds: ['h1', 'h2'],
    };
    const wipe = finalizeExpeditionToVillage(wipeExp, [h1, h2], village);
    expect(wipe.fullWipe).toBe(true);
    expect(wipe.extractedGold).toBe(0);
    expect(wipe.extractedItemCount).toBe(0);
  });
});
