import { describe, expect, it } from 'vitest';
import { createEmptyMap, setTile } from './grid';
import { evaluateMiasmaTick, getDirectionalCover, hasLineOfSight } from './los';

describe('line of sight, directional cover, and miasma ticks', () => {
  it('blocks LOS through walls and full_cover, but allows seeing over half_cover', () => {
    const map = createEmptyMap(6, 3);
    setTile(map, { x: 3, y: 1 }, { kind: 'wall' });
    expect(hasLineOfSight(map, { x: 1, y: 1 }, { x: 5, y: 1 })).toBe(false);

    setTile(map, { x: 3, y: 1 }, { kind: 'half_cover' });
    expect(hasLineOfSight(map, { x: 1, y: 1 }, { x: 5, y: 1 })).toBe(true);

    setTile(map, { x: 3, y: 1 }, { kind: 'full_cover' });
    expect(hasLineOfSight(map, { x: 1, y: 1 }, { x: 5, y: 1 })).toBe(false);
  });

  it('prevents diagonal peeking through touching corner walls', () => {
    const map = createEmptyMap(4, 4);
    setTile(map, { x: 2, y: 1 }, { kind: 'wall' });
    setTile(map, { x: 1, y: 2 }, { kind: 'wall' });
    expect(hasLineOfSight(map, { x: 1, y: 1 }, { x: 2, y: 2 })).toBe(false);
  });

  it('calculates directional cover from all 4 cardinal directions', () => {
    const map = createEmptyMap(7, 7);
    const defender = { x: 3, y: 3 };

    setTile(map, { x: 3, y: 2 }, { kind: 'half_cover' }); // North
    setTile(map, { x: 4, y: 3 }, { kind: 'full_cover' }); // East

    expect(getDirectionalCover(map, { x: 3, y: 0 }, defender)).toBe('half');
    expect(getDirectionalCover(map, { x: 6, y: 3 }, defender)).toBe('full');
    expect(getDirectionalCover(map, { x: 3, y: 6 }, defender)).toBe('none');
    expect(getDirectionalCover(map, { x: 0, y: 3 }, defender)).toBe('none');
    // Adjacent melee ignores cover
    expect(getDirectionalCover(map, { x: 4, y: 3 }, defender)).toBe('none');
  });

  it('mitigates miasma hazard damage with Resolve stat', () => {
    const map = createEmptyMap(3, 3);
    setTile(map, { x: 1, y: 1 }, { kind: 'miasma', miasmaIntensity: 2 }); // raw 8 dmg

    const lowResolve = evaluateMiasmaTick(map, { x: 1, y: 1 }, 0);
    expect(lowResolve).toEqual({ inMiasma: true, damage: 8, appliesBurn: true });

    const highResolve = evaluateMiasmaTick(map, { x: 1, y: 1 }, 10);
    expect(highResolve).toEqual({ inMiasma: true, damage: 3, appliesBurn: true });

    const safeTile = evaluateMiasmaTick(map, { x: 0, y: 0 }, 0);
    expect(safeTile).toEqual({ inMiasma: false, damage: 0, appliesBurn: false });
  });
});
