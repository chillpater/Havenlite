import { describe, expect, it } from 'vitest';
import { createOakhavenIntroMap, INTRO_VILLAGERS } from '../data/introVillage';
import { isTileWalkableKind, getTile } from './grid';
import { buildInitialVillageFromIntro, computeStartingVillageBonus } from './introFlow';

describe('Oakhaven intro map and starting village bonus flow', () => {
  it('places all 8 starting villagers on walkable, unobstructed Oakhaven tiles', () => {
    const map = createOakhavenIntroMap();
    expect(INTRO_VILLAGERS).toHaveLength(8);
    for (const v of INTRO_VILLAGERS) {
      const tile = getTile(map, v.spawnPos);
      expect(tile).toBeDefined();
      expect(tile && isTileWalkableKind(tile.kind)).toBe(true);
    }
  });

  it('scales starting village bonuses with surviving defenders and rescued NPCs', () => {
    const low = computeStartingVillageBonus({
      survivingHeroIds: ['bram'],
      rescuedNpcIds: [],
      lostVillagerIds: ['lyra', 'torin', 'maren'],
    });
    const high = computeStartingVillageBonus({
      survivingHeroIds: ['bram', 'lyra', 'torin', 'maren'],
      rescuedNpcIds: ['aldous', 'hilda', 'pip', 'tobi'],
      lostVillagerIds: [],
    });

    expect(high.bonusGold).toBeGreaterThan(low.bonusGold);
    expect(high.bonusWood).toBeGreaterThan(low.bonusWood);
    expect(high.startingFoodRations).toBeGreaterThan(low.startingFoodRations);
  });

  it('promotes surviving defenders to Level 1 heroes and logs lost villagers in memorial', () => {
    const { village } = buildInitialVillageFromIntro(
      [
        { villagerId: 'bram', weaponId: 'pitchfork', itemId: 'poultice' },
        { villagerId: 'lyra', weaponId: 'shortbow', itemId: 'smoke_herb' },
      ],
      {
        survivingHeroIds: ['bram', 'lyra'],
        rescuedNpcIds: ['hilda'],
        lostVillagerIds: ['tobi'],
      },
    );

    expect(village.roster).toHaveLength(2);
    expect(village.roster[0]?.level).toBe(1);
    expect(village.roster[0]?.unspentSkillPoints).toBe(1);
    expect(village.roster[0]?.equipment.weapon?.templateId).toBe('pitchfork');
    expect(village.roster[0]?.skillProgress.battleUnlockedItemTrees).toContain('polearm');
    expect(village.memorial).toHaveLength(1);
    expect(village.memorial[0]?.name).toBe('Young Tobi');
  });
});
