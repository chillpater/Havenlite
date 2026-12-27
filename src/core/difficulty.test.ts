import { describe, expect, it } from 'vitest';
import {
  createLockedPlaythroughConfig,
  DIFFICULTY_PRESETS,
  getStoryTargetFloor,
  validateMusterBudget,
} from './difficulty';

describe('difficulty presets, mode lock, and muster budget validation', () => {
  it('enforces Story Mode floor caps and Endless uncapped mode', () => {
    expect(getStoryTargetFloor('story', 'easy')).toBe(50);
    expect(getStoryTargetFloor('story', 'normal')).toBe(100);
    expect(getStoryTargetFloor('story', 'hard')).toBe(100);
    expect(getStoryTargetFloor('endless', 'normal')).toBeNull();

    const cfg = createLockedPlaythroughConfig('story', 'normal');
    expect(cfg.locked).toBe(true);
    expect(Object.isFrozen(cfg)).toBe(true);
    expect(cfg.targetFloor).toBe(100);
  });

  it('allows Normal difficulty to fund exactly 4 villagers + 1 weapon (6) + 1 item (4) each', () => {
    const fourVillagers = [
      { villagerId: 'bram', weaponCost: 6, itemCost: 4 },
      { villagerId: 'lyra', weaponCost: 6, itemCost: 4 },
      { villagerId: 'torin', weaponCost: 6, itemCost: 4 },
      { villagerId: 'maren', weaponCost: 6, itemCost: 4 },
    ];
    const check = validateMusterBudget('normal', fourVillagers);
    expect(check).toEqual({
      valid: true,
      spentPoints: 80,
      remainingPoints: 0,
    });
    expect(DIFFICULTY_PRESETS.normal.startingMusterPoints).toBe(80);
  });

  it('rejects empty squads, >4 villagers, and overspending', () => {
    expect(validateMusterBudget('normal', []).valid).toBe(false);
    expect(
      validateMusterBudget('hard', [
        { villagerId: '1', weaponCost: 9, itemCost: 6 },
        { villagerId: '2', weaponCost: 9, itemCost: 6 },
        { villagerId: '3', weaponCost: 9, itemCost: 6 },
      ]).valid,
    ).toBe(false); // 75 > 62
  });
});
