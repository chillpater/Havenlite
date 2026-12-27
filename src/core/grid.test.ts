import { describe, expect, it } from 'vitest';
import {
  BASE_MOVE_AP_COST,
  createEmptyMap,
  findPath,
  getReachableTiles,
  posKey,
  setTile,
} from './grid';

describe('grid pathfinding and reachability', () => {
  it('finds shortest path around walls and reports exact AP cost', () => {
    const map = createEmptyMap(5, 5);
    setTile(map, { x: 2, y: 1 }, { kind: 'wall' });
    setTile(map, { x: 2, y: 2 }, { kind: 'wall' });
    setTile(map, { x: 2, y: 3 }, { kind: 'wall' });

    const res = findPath(map, { x: 1, y: 2 }, { x: 3, y: 2 });
    expect(res).not.toBeNull();
    // Must detour around row 0 or row 4: 6 steps * 10 AP = 60 AP
    expect(res?.path.length).toBe(6);
    expect(res?.totalApCost).toBe(6 * BASE_MOVE_AP_COST);
    expect(res?.path.at(-1)).toEqual({ x: 3, y: 2 });
  });

  it('respects blocked unit tiles and returns null for unreachable goals', () => {
    const map = createEmptyMap(3, 3);
    const blocked = new Set([posKey({ x: 1, y: 0 }), posKey({ x: 0, y: 1 })]);

    const res = findPath(map, { x: 0, y: 0 }, { x: 2, y: 2 }, { blockedKeys: blocked });
    expect(res).toBeNull();
  });

  it('accounts for miasma tile cost and maxApCost budget', () => {
    const map = createEmptyMap(4, 1);
    setTile(map, { x: 1, y: 0 }, { kind: 'miasma', miasmaIntensity: 1 });

    // Step 1 into miasma = 12 AP, step 2 into floor = 10 AP -> 22 AP total
    const within = findPath(map, { x: 0, y: 0 }, { x: 2, y: 0 }, { maxApCost: 22 });
    expect(within?.totalApCost).toBe(22);

    const tooTight = findPath(map, { x: 0, y: 0 }, { x: 2, y: 0 }, { maxApCost: 20 });
    expect(tooTight).toBeNull();
  });

  it('computes all reachable tiles within an AP budget', () => {
    const map = createEmptyMap(5, 5);
    const reachable = getReachableTiles(map, { x: 2, y: 2 }, 20);
    // Diamond of Manhattan radius 2 excluding center = 12 tiles
    expect(reachable.size).toBe(12);
    expect(reachable.get(posKey({ x: 2, y: 0 }))?.apCost).toBe(20);
    expect(reachable.has(posKey({ x: 2, y: 2 }))).toBe(false);
  });
});
