import { describe, expect, it } from 'vitest';
import { instantiateItem } from '../data/items';
import {
  addLootToPersonalBag,
  addLootToWorkshopCart,
  computeEffectiveHeroStats,
  equipItemInVillage,
  unequipItemInVillage,
} from './inventory';
import type { Hero, VillageState } from './types';

function makeHero(race: Hero['race'] = 'human'): Hero {
  return {
    id: 'h1',
    name: 'Test',
    race,
    status: 'active',
    level: 1,
    xp: 0,
    unspentSkillPoints: 0,
    baseStats: { vitality: 5, might: 5, agility: 5, intellect: 5, resolve: 5, perception: 5 },
    currentHp: 24,
    maxHp: 24,
    equipment: { weapon: null, armor: null, trinket: null, consumable: null },
    skillProgress: { nodeRanks: {}, battleUnlockedItemTrees: [], scrollUnlockedMagicTrees: [] },
    personalBag: { capacity: 2, loot: { gold: 0, materials: {}, items: [] } },
    expeditionsCompleted: 0,
    kills: 0,
  };
}

function makeVillage(stash: VillageState['stash']): VillageState {
  return {
    gold: 0,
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
    stash,
    roster: [],
    memorial: [],
  };
}

describe('village-only equipment, personal bags, and Workshop Cart', () => {
  it('blocks mid-dungeon gear swaps and allows equipping in village with stat bonuses', () => {
    const halberd = instantiateItem('abyssal_halberd', 'item-1');
    const hero = makeHero('human');
    const village = makeVillage([halberd]);

    expect(() => equipItemInVillage(hero, village, 'item-1', { inVillage: false })).toThrow();

    const equipped = equipItemInVillage(hero, village, 'item-1', { inVillage: true });
    expect(equipped.hero.equipment.weapon?.instanceId).toBe('item-1');
    expect(equipped.village.stash).toHaveLength(0);
    expect(computeEffectiveHeroStats(equipped.hero).might).toBe(9); // 5 + 4

    const unequipped = unequipItemInVillage(equipped.hero, equipped.village, 'weapon', {
      inVillage: true,
    });
    expect(unequipped.hero.equipment.weapon).toBeNull();
    expect(unequipped.village.stash).toHaveLength(1);
  });

  it('enforces Dwarf-only Blunderbuss equip restriction', () => {
    const gun = instantiateItem('dwarf_blunderbuss', 'gun-1');
    const human = makeHero('human');
    const dwarf = makeHero('dwarf');
    const village = makeVillage([gun]);

    expect(() => equipItemInVillage(human, village, 'gun-1', { inVillage: true })).toThrow();
    const ok = equipItemInVillage(dwarf, village, 'gun-1', { inVillage: true });
    expect(ok.hero.equipment.weapon?.templateId).toBe('dwarf_blunderbuss');
  });

  it('enforces personal bag and Workshop Cart capacity limits with overflow', () => {
    const i1 = instantiateItem('poultice', 'p1');
    const i2 = instantiateItem('smoke_herb', 'p2');
    const i3 = instantiateItem('iron_spear', 'p3');

    const bagRes = addLootToPersonalBag(
      { capacity: 2, loot: { gold: 5, materials: { iron: 1 }, items: [] } },
      { gold: 20, materials: { iron: 2 }, items: [i1, i2, i3] },
    );
    expect(bagRes.bag.loot.items).toHaveLength(2);
    expect(bagRes.overflowItems).toHaveLength(1);
    expect(bagRes.bag.loot.gold).toBe(25);

    const cartRes = addLootToWorkshopCart(
      { capacity: 4, loot: { gold: 0, materials: {}, items: [] } },
      { gold: 10, materials: { wood: 5 }, items: bagRes.overflowItems },
    );
    expect(cartRes.cart.loot.items).toHaveLength(1);
    expect(cartRes.overflowItems).toHaveLength(0);
  });
});
