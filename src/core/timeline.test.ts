import { describe, expect, it } from 'vitest';
import {
  advanceTurn,
  calculateTurnDelay,
  getOrderedActiveUnits,
  MIN_PASS_CT_DELAY,
  previewTimelineAfterAction,
} from './timeline';
import { MAX_AP_PER_TURN, type CombatUnit } from './types';

function makeUnit(id: string, ct: number, apSpentThisTurn = 0): CombatUnit {
  return {
    id,
    name: id,
    faction: 'player',
    pos: { x: 0, y: 0 },
    hp: 20,
    maxHp: 20,
    ct,
    apRemaining: MAX_AP_PER_TURN - apSpentThisTurn,
    apSpentThisTurn,
    cooldowns: {},
    statuses: [],
    reaction: null,
    downed: false,
  };
}

describe('100-AP timeline and Burst engine', () => {
  it('applies linear CT delay up to 50 AP and +35 CT Burst penalty above 50 AP', () => {
    expect(calculateTurnDelay(30)).toEqual({ apSpent: 30, isBurst: false, ctDelay: 30 });
    expect(calculateTurnDelay(50)).toEqual({ apSpent: 50, isBurst: false, ctDelay: 50 });
    expect(calculateTurnDelay(51)).toEqual({ apSpent: 51, isBurst: true, ctDelay: 86 });
    expect(calculateTurnDelay(100)).toEqual({ apSpent: 100, isBurst: true, ctDelay: 135 });
  });

  it('orders active units deterministically and skips downed/dead units', () => {
    const u1 = makeUnit('b-unit', 20);
    const u2 = makeUnit('a-unit', 20);
    const u3 = { ...makeUnit('dead-unit', 0), hp: 0 };
    const u4 = { ...makeUnit('downed-unit', 5), downed: true };

    const ordered = getOrderedActiveUnits([u1, u2, u3, u4]);
    expect(ordered.map((u) => u.id)).toEqual(['a-unit', 'b-unit']);
  });

  it('advances turn, normalizes CT, and resets AP without mutating input', () => {
    const hero = makeUnit('hero', 0, 60); // Burst: 60 + 35 = 95 CT
    const goblin = makeUnit('goblin', 30);
    const units = [hero, goblin];

    const res = advanceTurn(units, 'hero');
    expect(res.delayApplied).toEqual({ apSpent: 60, isBurst: true, ctDelay: 95 });
    expect(res.nextActiveUnitId).toBe('goblin');

    const nextGoblin = res.units.find((u) => u.id === 'goblin');
    const nextHero = res.units.find((u) => u.id === 'hero');
    expect(nextGoblin?.ct).toBe(0);
    expect(nextHero?.ct).toBe(65); // 95 - 30 normalized
    expect(nextHero?.apRemaining).toBe(100);
    expect(nextHero?.apSpentThisTurn).toBe(0);

    // Input array untouched
    expect(hero.ct).toBe(0);
    expect(hero.apSpentThisTurn).toBe(60);
  });

  it('uses minimum pass delay when ending turn with 0 AP spent', () => {
    const hero = makeUnit('hero', 0, 0);
    const res = advanceTurn([hero], 'hero');
    expect(res.delayApplied.ctDelay).toBe(MIN_PASS_CT_DELAY);
  });

  it('produces accurate ghost timeline previews for normal and Burst actions', () => {
    const hero = makeUnit('hero', 0, 30);
    const goblin = makeUnit('goblin', 40);
    const brute = makeUnit('brute', 70);

    // +20 AP -> 50 AP total (no Burst, CT 50 -> between goblin 40 and brute 70)
    const normalPreview = previewTimelineAfterAction([hero, goblin, brute], 'hero', 20);
    const normalGhost = normalPreview.find((e) => e.isGhost);
    expect(normalGhost).toEqual({ unitId: 'hero', ct: 50, isGhost: true, isBurst: false });
    expect(normalPreview.map((e) => `${e.unitId}${e.isGhost ? '*' : ''}`)).toEqual([
      'hero',
      'goblin',
      'hero*',
      'brute',
    ]);

    // +30 AP -> 60 AP total (Burst, CT 95 -> after brute 70)
    const burstPreview = previewTimelineAfterAction([hero, goblin, brute], 'hero', 30);
    const burstGhost = burstPreview.find((e) => e.isGhost);
    expect(burstGhost).toEqual({ unitId: 'hero', ct: 95, isGhost: true, isBurst: true });
    expect(burstPreview[burstPreview.length - 1]?.isGhost).toBe(true);
  });
});
